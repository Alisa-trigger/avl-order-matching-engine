// server.js - connects browsers (WebSocket) to the C++ engine (stdin/stdout).
// Only dependency: ws
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const readline = require('readline');
const { spawn } = require('child_process');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const ENGINE_PATH = process.platform === 'win32'
  ? path.join(__dirname, 'engine.exe')
  : path.join(__dirname, 'engine');

if (!fs.existsSync(ENGINE_PATH)) {
  console.log('Engine not built. Build it with:');
  console.log('  g++ -O2 -Wall -std=c++17 -static main.cpp -o engine');
  process.exit(1);
}

// ---------------- Engine process ----------------
let engine = null;
let pending = [];        // FIFO queue of resolve functions, one per command sent
let latest = null;       // last engine reply (sent to newly connected clients)
let resetting = false;   // true while the Reset button is restarting the engine

function startEngine() {
  engine = spawn(ENGINE_PATH);
  engine.stdin.on('error', () => {});   // ignore writes to an engine that is shutting down
  const rl = readline.createInterface({ input: engine.stdout });
  rl.on('line', (line) => {
    const resolve = pending.shift();      // the oldest waiting command gets this reply
    if (resolve) resolve(line);
  });
  engine.on('exit', () => {
    console.log('Engine stopped - restarting with an empty order book');
    engine = null;
    pending.forEach((r) => r('{"event":{"type":"error","msg":"engine restarted"},"trades":[],"rotations":[],"buy":null,"sell":null,"ids":null}'));
    pending = [];
    latest = null;
    botOrders = [];
    lastPrice = 100;
    setTimeout(() => {
      startEngine();
      if (resetting) {            // tell every page to reload and start fresh
        resetting = false;
        wss.clients.forEach((c) => { if (c.readyState === 1) c.send(JSON.stringify({ type: 'reset' })); });
      }
    }, 300);
  });
}

// Send one command, get a Promise of the parsed JSON reply.
function send(cmd) {
  return new Promise((resolve) => {
    if (!engine) { resolve({ event: { type: 'error', msg: 'engine restarting' }, trades: [], rotations: [], buy: null, sell: null, ids: null }); return; }
    pending.push((line) => resolve(JSON.parse(line)));
    engine.stdin.write(cmd + '\n');
  });
}

// ---------------- HTTP (static files + /info) ----------------
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

function lanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const n of nets[name]) {
      if (n.family === 'IPv4' && !n.internal) return n.address;
    }
  }
  return null;
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);

  if (urlPath === '/info') {
    const proto = req.headers['x-forwarded-proto'] || 'http';
    const host = req.headers['host'];
    res.writeHead(200, { 'Content-Type': 'application/json' });
    const ip = lanIp();
    res.end(JSON.stringify({
      phoneUrl: proto + '://' + host + '/phone.html',
      lanUrl: ip ? 'http://' + ip + ':' + PORT + '/phone.html' : null   // used when opened as localhost
    }));
    return;
  }

  let file = path.normalize(path.join(PUBLIC_DIR, urlPath === '/' ? 'index.html' : urlPath));
  if (urlPath.includes('..') || !file.startsWith(PUBLIC_DIR)) {   // block path traversal
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'text/plain' });
    res.end(data);
  });
});

// ---------------- WebSocket ----------------
const wss = new WebSocketServer({ server });
let botsOn = false;   // bots stay OFF until someone switches them on

function broadcast(reply) {
  latest = reply;
  const text = JSON.stringify(Object.assign({ type: 'update' }, reply, { botsOn }));
  wss.clients.forEach((c) => { if (c.readyState === 1) c.send(text); });
}

function cleanName(s) {
  s = String(s || '').replace(/[^A-Za-z0-9 ]/g, '').trim().slice(0, 16);
  return s || 'anon';
}

function validInt(x) {
  return Number.isInteger(x) && x >= 1 && x <= 99999;
}

// Place an order in the engine and broadcast the result. Returns the reply.
async function placeOrder(side, price, qty, name) {
  const reply = await send(side + ' ' + price + ' ' + qty + ' ' + name);
  noteTrades(reply);
  broadcast(reply);
  return reply;
}

let lastPrice = 100;
function noteTrades(reply) {
  if (reply.trades && reply.trades.length > 0) lastPrice = reply.trades[reply.trades.length - 1].price;
}

wss.on('connection', (ws) => {
  let recent = [];   // timestamps of this connection's recent orders (anti-spam)

  // New client gets the current state straight away.
  // (old trades/rotations are cleared so the client does not show them twice)
  if (latest) ws.send(JSON.stringify(Object.assign({ type: 'update' }, latest, { trades: [], rotations: [], botsOn })));
  else send('STATE').then(broadcast);

  ws.on('message', async (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }

    if (msg.type === 'hello') {
      send('STATE').then(broadcast);
    } else if (msg.type === 'order') {
      const now = Date.now();
      recent = recent.filter((t) => now - t < 1000);
      if (recent.length >= 5) { ws.send(JSON.stringify({ type: 'error', msg: 'Too many orders, slow down' })); return; }
      recent.push(now);

      const side = msg.side === 'BUY' ? 'BUY' : msg.side === 'SELL' ? 'SELL' : null;
      const price = Number(msg.price), qty = Number(msg.qty);
      if (!side || !validInt(price) || !validInt(qty)) {
        ws.send(JSON.stringify({ type: 'error', msg: 'Price and quantity must be whole numbers from 1 to 99999' }));
        return;
      }
      const reply = await placeOrder(side, price, qty, cleanName(msg.name));
      ws.send(JSON.stringify({ type: 'ack', id: reply.event.id, trades: reply.trades }));
    } else if (msg.type === 'cancel') {
      const id = Number(msg.id);
      if (!Number.isInteger(id)) return;
      const reply = await send('CANCEL ' + id);
      broadcast(reply);
      ws.send(JSON.stringify({ type: 'cancelAck', id, ok: reply.event.ok }));
    } else if (msg.type === 'reset') {
      if (!engine) return;
      resetting = true;
      botsOn = false;
      engine.kill();              // the exit handler above starts a new one
    } else if (msg.type === 'bots') {
      botsOn = !!msg.on;
      send('STATE').then(broadcast);
    }
  });
});

// ---------------- Bots ----------------
const BOT_NAMES = ['BotAhmed', 'BotHina', 'BotUsman', 'BotMaryam', 'BotHamza', 'BotAyesha'];
let botOrders = [];   // ids of orders placed by bots, oldest first

function countNodes(t) { return t ? 1 + countNodes(t.l) + countNodes(t.r) : 0; }

async function botStep() {
  if (!botsOn || !engine || !latest) return;
  const resting = Math.max(countNodes(latest.buy), countNodes(latest.sell));
  const wantCancel = botOrders.length > 12 ? Math.random() < 0.5 : false;
  const bookTooBig = resting > 20 && Math.random() < 0.8;

  if ((wantCancel || bookTooBig) && botOrders.length > 0) {
    const id = botOrders.shift();                       // oldest bot order
    broadcast(await send('CANCEL ' + id));
    return;
  }
  const side = Math.random() < 0.5 ? 'BUY' : 'SELL';
  const price = Math.max(1, lastPrice + Math.floor(Math.random() * 7) - 3);   // +-3 around last trade
  const qty = 1 + Math.floor(Math.random() * 10);
  const name = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
  const reply = await placeOrder(side, price, qty, name);
  botOrders.push(reply.event.id);
}
setInterval(() => { botStep().catch(() => {}); }, 1200);

// ---------------- Start ----------------
startEngine();
server.listen(PORT, '0.0.0.0', () => {
  console.log('Main screen: http://localhost:' + PORT);
  const ip = lanIp();
  if (ip) console.log('Phone page (same Wi-Fi): http://' + ip + ':' + PORT + '/phone.html');
  send('STATE').then(broadcast);
});
