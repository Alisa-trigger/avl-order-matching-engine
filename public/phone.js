// phone.js - the page classmates use to trade.
const $ = (id) => document.getElementById(id);

let myName = '';
let side = 'BUY';
let priceTouched = false;   // true once the user types a price, so we stop pre-filling it
let latest = null;          // last update from the server
let lastPrice = null;
let myOrders = [];          // orders placed from this phone: { id, side }
const myTrades = [];        // lines of text
const sentSides = [];       // sides of orders still waiting for a reply (replies arrive in order)

// ---------- name (remembered in localStorage) ----------
function cleanName(text) {
  return String(text || '').replace(/[^A-Za-z0-9 ]/g, '').trim().slice(0, 16) || 'anon';
}
function useName(name) {
  myName = cleanName(name);
  try { localStorage.setItem('traderName', myName); } catch (e) { /* private mode */ }
  $('who').textContent = myName;
  $('nameBox').style.display = 'none';
}
let savedName = '';
try { savedName = localStorage.getItem('traderName') || ''; } catch (e) { /* private mode */ }
if (savedName) useName(savedName);
else $('nameBox').style.display = 'flex';
$('nameGo').onclick = () => useName($('nameIn').value);

// ---------- pop-up message ----------
let toastTimer;
function toast(text, kind) {   // kind: 'ok' (green) or 'err' (red)
  const box = $('toast');
  box.textContent = text;
  box.className = 'show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.className = ''; }, 3200);
}

// ---------- BUY / SELL, price and quantity ----------
// A buyer is offered the best ask, a seller the best bid.
function prefillPrice() {
  if (priceTouched || !latest) return;
  const opposite = leftmost(side === 'BUY' ? latest.sell : latest.buy);
  const own = leftmost(side === 'BUY' ? latest.buy : latest.sell);
  const price = opposite ? opposite.p : own ? own.p : lastPrice;
  if (price) $('price').value = price;
}
function chooseSide(newSide) {
  side = newSide;
  priceTouched = false;
  $('tBuy').classList.toggle('active', side === 'BUY');
  $('tSell').classList.toggle('active', side === 'SELL');
  $('place').textContent = 'Place ' + side + ' Order';
  $('place').className = side === 'SELL' ? 'sell' : '';
  prefillPrice();
}
$('tBuy').onclick = () => chooseSide('BUY');
$('tSell').onclick = () => chooseSide('SELL');

function step(id, change) {   // the + and - buttons
  const input = $(id);
  input.value = Math.max(1, (parseInt(input.value, 10) || 0) + change);
  if (id === 'price') priceTouched = true;
}
$('pMinus').onclick = () => step('price', -1);
$('pPlus').onclick = () => step('price', 1);
$('qMinus').onclick = () => step('qty', -1);
$('qPlus').onclick = () => step('qty', 1);
$('price').oninput = () => { priceTouched = true; };

// ---------- my orders and my trades ----------
function renderOrders() {
  // the ID tree holds every order still waiting
  const waiting = {};
  if (latest) inOrder(latest.ids).forEach((item) => { waiting[item.node.id] = item.node; });

  const html = myOrders.map((order) => {
    const node = waiting[order.id];
    if (!node) return '<div class="item filled"><span>#' + order.id + ' ' + order.side + ' &nbsp;Filled</span></div>';
    return '<div class="item"><span><b class="' + node.s + '">' + order.side + '</b> #' + order.id + ' &nbsp;' +
      node.q + ' shares @ Rs ' + node.p + '</span><button class="cancel" data-id="' + order.id + '">Cancel</button></div>';
  }).join('');
  $('orders').innerHTML = html || '<div class="none">No orders yet</div>';
}

function recordTrades(trades) {
  const time = new Date().toTimeString().slice(0, 8);
  for (const t of trades) {
    if (t.buyer !== myName && t.seller !== myName) continue;
    const what = t.buyer === myName ? 'Bought ' : 'Sold ';
    const who = t.buyer === myName ? 'from ' + t.seller : 'to ' + t.buyer;
    myTrades.unshift(time + '  ' + what + t.qty + ' NOVA shares ' + who + ' @ Rs ' + t.price);
    if (myTrades.length > 15) myTrades.pop();
  }
  if (myTrades.length) {
    $('trades').innerHTML = myTrades.map((line) => '<div class="item small">' + esc(line) + '</div>').join('');
  }
}

// ---------- bottom tabs: one section at a time ----------
document.querySelectorAll('.tabbar button').forEach((button) => {
  button.onclick = () => {
    document.body.dataset.tab = button.dataset.tab;   // the CSS shows only this section
    document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('active', b === button));
    window.scrollTo(0, 0);
    resizeTrees();   // a hidden drawing has no size, so measure again
  };
});

// ---------- live trees (same drawing code as the main screen) ----------
const buyView = new TreeView($('cvA'), $('infoA'));
const sellView = new TreeView($('cvB'), $('infoB'));
function resizeTrees() {
  buyView.resize();
  sellView.resize();
}
window.addEventListener('resize', resizeTrees);
resizeTrees();
function frame(now) {
  buyView.draw(now);
  sellView.draw(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- messages from the server ----------
function onUpdate(update) {
  latest = update;
  const bid = leftmost(update.buy), ask = leftmost(update.sell);
  $('qBid').textContent = bid ? bid.p : '-';
  $('qAsk').textContent = ask ? ask.p : '-';
  if (update.trades.length) {
    lastPrice = update.trades[update.trades.length - 1].price;
    $('qLast').textContent = lastPrice;
    recordTrades(update.trades);
  }
  prefillPrice();
  renderOrders();
  buyView.update(update.buy, false);
  sellView.update(update.sell, false);
}

// Reply to an order we placed.
function onAck(reply) {
  const mySide = sentSides.shift();
  myOrders.unshift({ id: reply.id, side: mySide });
  if (reply.trades.length) {
    let qty = 0, cost = 0;
    reply.trades.forEach((t) => { qty += t.qty; cost += t.qty * t.price; });
    const average = Math.round(cost / qty * 100) / 100;
    toast('✅ Matched! You ' + (mySide === 'BUY' ? 'bought ' : 'sold ') + qty + ' NOVA shares @ Rs ' + average, 'ok');
  } else {
    toast('Order #' + reply.id + ' placed', 'ok');
  }
  renderOrders();
}

function onCancelAck(reply) {
  if (reply.ok) {
    myOrders = myOrders.filter((order) => order.id !== reply.id);
    toast('Order #' + reply.id + ' cancelled', 'ok');
  } else {
    toast('Order #' + reply.id + ' is already gone', 'err');
  }
  renderOrders();
}

const server = connectToServer((message) => {
  if (message.type === 'update') onUpdate(message);
  else if (message.type === 'ack') onAck(message);
  else if (message.type === 'cancelAck') onCancelAck(message);
  else if (message.type === 'error') toast(message.msg, 'err');
  else if (message.type === 'reset') location.reload();   // the exchange was emptied
});

// ---------- place and cancel ----------
$('place').onclick = () => {
  const price = parseInt($('price').value, 10);
  const qty = parseInt($('qty').value, 10);
  if (!(price >= 1) || !(qty >= 1)) { toast('Enter a price and quantity', 'err'); return; }
  if (!server.send({ type: 'order', side: side, price: price, qty: qty, name: myName })) {
    toast('Not connected yet...', 'err');
    return;
  }
  sentSides.push(side);
};

$('orders').onclick = (event) => {
  const id = event.target.dataset.id;   // set only on Cancel buttons
  if (id) server.send({ type: 'cancel', id: Number(id) });
};
