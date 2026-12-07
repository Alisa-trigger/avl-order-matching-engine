// main.js - connects everything on the main screen.
const $ = (id) => document.getElementById(id);

const viewA = new TreeView($('cvA'), $('infoA'));    // buy tree (or ID tree)
const viewB = new TreeView($('cvB'), $('infoB'));   // sell tree
let showIdTree = false;
let latest = null;        // last update from the server
let botsOn = false;

// ---------- pages (chosen by the #name at the end of the address) ----------
// page name -> [title, subtitle]
const PAGES = {
  trees: ['Live Trees', 'Every waiting order is one node of an AVL tree'],
  book: ['Order Book', 'Waiting orders grouped by price'],
  performance: ['Performance', 'AVL engine against a naive linked list'],
  help: ['How it works', 'The idea in plain words']
};

function showPage() {
  const name = location.hash.slice(1);
  const page = PAGES[name] ? name : 'trees';
  $('pageTitle').textContent = PAGES[page][0];
  $('pageSub').textContent = PAGES[page][1];
  document.body.dataset.page = page;   // the CSS shows only this page
  document.querySelectorAll('nav a').forEach((link) => link.classList.toggle('active', link.hash === '#' + page));
  $('tip').style.display = 'none';
  resizeAll();   // a hidden canvas has no size, so measure again
}
window.addEventListener('hashchange', showPage);

function resizeAll() {
  viewA.resize();
  viewB.resize();
  drawPriceLine();
}
window.addEventListener('resize', resizeAll);

// ---------- trees ----------
function renderTrees() {
  if (!latest) return;
  if (showIdTree) {
    viewA.update(latest.ids, true);
  } else {
    viewA.update(latest.buy, false);
    viewB.update(latest.sell, false);
  }
}

// redraw the trees about 60 times a second, while the Trees page is open
function frame(now) {
  if (document.body.dataset.page === 'trees') {
    viewA.draw(now);
    if (!showIdTree) viewB.draw(now);
  }
  requestAnimationFrame(frame);
}

// ---------- Buy/Sell and Order ID tabs ----------
function chooseTab(idTab) {
  showIdTree = idTab;
  $('treeArea').classList.toggle('idmode', idTab);   // hides the sell tree
  $('tabBS').classList.toggle('active', !idTab);
  $('tabID').classList.toggle('active', idTab);
  $('nameA').textContent = idTab ? 'Order ID tree (key = order number)' : 'Buy tree';
  $('nameA').className = idTab ? 'tag ids' : 'tag buy';
  $('howA').textContent = idTab
    ? 'Left = smaller order number (older). This tree finds any order fast, so it can be cancelled.'
    : 'Left = better (higher price, then earlier). BEST = next to be matched.';
  viewA.clear();
  viewB.clear();
  resizeAll();        // the drawing area changed width
  renderTrees();
}
$('tabBS').onclick = () => chooseTab(false);
$('tabID').onclick = () => chooseTab(true);

// ---------- tooltip on tree nodes ----------
function ordinal(n) {   // 1 -> 1st, 2 -> 2nd, 11 -> 11th
  if (n % 100 >= 11 && n % 100 <= 13) return n + 'th';
  return n + (['th', 'st', 'nd', 'rd'][n % 10] || 'th');
}

function addTooltip(view) {
  const tip = $('tip');
  function show(event) {
    const n = view.nodeFor(event.target);
    if (!n) { tip.style.display = 'none'; return; }
    tip.textContent = 'Order #' + n.id + ' · ' + n.name + ' wants to ' + (n.side === 'B' ? 'BUY' : 'SELL') + ' ' +
      n.qty + ' shares at Rs ' + n.price + ' · arrived ' + ordinal(n.id);
    tip.style.display = 'block';
    tip.style.left = Math.min(event.clientX + 14, window.innerWidth - 290) + 'px';
    tip.style.top = (event.clientY + 14) + 'px';
  }
  view.svg.addEventListener('mousemove', show);
  view.svg.addEventListener('click', show);
  view.svg.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
}
addTooltip(viewA);
addTooltip(viewB);

// ---------- messages from the server ----------
function showMessage(text, ok) {   // green if ok, otherwise red. Stays until the next message.
  const box = $('msg');
  box.textContent = text;
  box.className = ok ? 'ok' : '';
}

// Describe what happened to an order placed from this screen.
function describeAck(reply) {
  if (!reply.trades.length) return 'Order #' + reply.id + ' is waiting in the book.';
  const parts = reply.trades.map((t) => t.buyer + ' bought ' + t.qty + ' from ' + t.seller + ' @ Rs ' + t.price);
  return 'Order #' + reply.id + ' matched: ' + parts.join(', ');
}

// Numbers in the right panel: how many orders wait, and buy vs sell shares.
function renderMarket(update) {
  const total = (tree) => inOrder(tree).reduce((sum, item) => sum + item.node.q, 0);
  const buying = total(update.buy), selling = total(update.sell);
  $('stWaiting').textContent = inOrder(update.ids).length;
  $('buyShare').textContent = 'Buy ' + buying + ' shares';
  $('sellShare').textContent = 'Sell ' + selling + ' shares';
  $('depthBuy').style.flex = buying || 1;     // bar widths follow the share counts
  $('depthSell').style.flex = selling || 1;
}

function onUpdate(update) {
  latest = update;
  botsOn = update.botsOn;
  $('botBtn').textContent = botsOn ? 'Bots: ON' : 'Bots: OFF';
  if (update.event.type === 'error') showMessage(update.event.msg);
  renderTrees();
  renderBook(update.buy, update.sell);
  renderMarket(update);
  if (update.trades.length) addTrades(update.trades);
  if (update.rotations.length) showRotations(update.rotations);
  else if (update.event.type === 'order' || update.event.type === 'cancel') showNoRotation();
}

const server = connectToServer((message) => {
  if (message.type === 'update') onUpdate(message);
  else if (message.type === 'error') showMessage(message.msg);
  else if (message.type === 'ack') showMessage(describeAck(message), true);
  else if (message.type === 'cancelAck') {
    showMessage('Order #' + message.id + (message.ok ? ' cancelled.' : ' is not in the book.'), message.ok);
  } else if (message.type === 'reset') location.reload();
});

// ---------- buttons and forms ----------
$('orderForm').onsubmit = (event) => {
  event.preventDefault();
  const form = event.target;
  const side = event.submitter ? event.submitter.value : 'BUY';   // which button was pressed
  server.send({ type: 'order', side: side, price: Number(form.price.value), qty: Number(form.qty.value), name: form.name.value });
};

$('cancelForm').onsubmit = (event) => {
  event.preventDefault();
  const id = Number(event.target.orderId.value);
  if (id >= 1) server.send({ type: 'cancel', id: id });
  else showMessage('Type the order number to cancel (hover a tree node to see it).');
};

$('botBtn').onclick = () => server.send({ type: 'bots', on: !botsOn });
$('resetBtn').onclick = () => {
  if (confirm('Delete all orders and start again?')) server.send({ type: 'reset' });
};

// ---------- QR code for the phone page ----------
$('joinBtn').onclick = () => $('joinCard').classList.toggle('show');
$('joinClose').onclick = () => $('joinCard').classList.remove('show');
fetch('info').then((r) => r.json()).then((info) => {
  // phones cannot open "localhost", so use the Wi-Fi address in that case
  const local = /^(localhost|127\.)/.test(location.hostname);
  const url = local && info.lanUrl ? info.lanUrl : info.phoneUrl;
  $('phoneUrl').textContent = url;
  try {
    new QRCode($('qr'), { text: url, width: 176, height: 176, correctLevel: QRCode.CorrectLevel.L });
  } catch (error) {
    $('phoneUrl').classList.add('big');   // QR library missing: show the address large instead
  }
});

showPage();
requestAnimationFrame(frame);
