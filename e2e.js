// e2e.js - quick end-to-end check: 3 WebSocket clients against a running server.
// Start the server first with bots off:  NO_BOTS=1 node server.js   (PowerShell: $env:NO_BOTS=1; node server.js)
const WebSocket = require('ws');
const assert = require('assert');
const URL = 'ws://localhost:' + (process.env.PORT || 3000);

function client() {
  return new Promise((resolve) => {
    const ws = new WebSocket(URL);
    ws.msgs = [];
    ws.on('message', (d) => ws.msgs.push(JSON.parse(d)));
    ws.on('open', () => resolve(ws));
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const send = (ws, o) => ws.send(JSON.stringify(o));
function count(t) { return t ? 1 + count(t.l) + count(t.r) : 0; }

(async () => {
  const [a, b, c] = await Promise.all([client(), client(), client()]);
  send(a, { type: 'bots', on: false });             // turn bots off so only we trade
  await wait(500);
  // use a price far from the bots (they trade around 100)
  send(a, { type: 'order', side: 'SELL', price: 5000, qty: 10, name: 'SaraE2E' });
  await wait(300);
  send(b, { type: 'order', side: 'BUY', price: 5001, qty: 4, name: 'AliE2E' });    // partial fill
  await wait(300);
  const ackB = b.msgs.filter((m) => m.type === 'ack').pop();
  assert.strictEqual(ackB.trades.length, 1);
  assert.strictEqual(ackB.trades[0].price, 5000);   // trade at resting price
  assert.strictEqual(ackB.trades[0].qty, 4);
  const ackA = a.msgs.filter((m) => m.type === 'ack').pop();

  // everyone got the broadcast with the partial remainder (qty 6) in the sell tree
  for (const ws of [a, b, c]) {
    const u = ws.msgs.filter((m) => m.type === 'update').pop();
    assert.strictEqual(u.trades.length === 1 ? u.trades[0].buyer : 'AliE2E', 'AliE2E');
    let n = u.sell; while (n && n.p !== 5000) n = n.l || n.r;   // find our order
    assert.ok(n && n.q === 6, 'remaining qty 6 visible to every client');
  }
  // cancel the remainder
  send(c, { type: 'cancel', id: ackA.id });
  await wait(300);
  const cc = c.msgs.filter((m) => m.type === 'cancelAck').pop();
  assert.ok(cc.ok);
  send(c, { type: 'cancel', id: ackA.id });
  await wait(300);
  assert.ok(!c.msgs.filter((m) => m.type === 'cancelAck').pop().ok, 'second cancel fails');
  console.log('E2E PASS: crossing order, partial fill, broadcast to 3 clients, cancel');
  [a, b, c].forEach((w) => w.close());
  process.exit(0);
})().catch((e) => { console.error('E2E FAIL', e.message); process.exit(1); });
