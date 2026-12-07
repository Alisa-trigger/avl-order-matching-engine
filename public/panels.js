// panels.js - rotation banner, order book, trade feed and benchmark chart.

// ===================== rotation banner =====================
const ROTATION_MEANING = {
  LL: 'tree was left-heavy',
  RR: 'tree was right-heavy',
  LR: 'left side leaned right (double rotation)',
  RL: 'right side leaned left (double rotation)'
};
const rotationQueue = [];
let bannerBusy = false;

// Add new rotation messages (at most 4 waiting) and show them one by one.
function showRotations(messages) {
  for (const text of new Set(messages)) {
    if (rotationQueue.length < 4) rotationQueue.push(text);
  }
  if (!bannerBusy) nextRotation();
}

// Shown when an order changed the trees without needing a rotation.
function showNoRotation() {
  if (bannerBusy) return;
  const banner = document.getElementById('rot');
  banner.className = 'rot idle';
  banner.textContent = 'Last change: no rotation needed, the trees were still balanced.';
}

// The last message stays on screen until something new happens.
function nextRotation() {
  const banner = document.getElementById('rot');
  const text = rotationQueue.shift();   // e.g. "RR rotation at 106"
  bannerBusy = Boolean(text);
  if (!text) return;
  const tree = text.includes('#') ? ' (Order ID tree)' : '';
  banner.className = 'rot active';
  banner.textContent = text + tree + ' — ' + ROTATION_MEANING[text.slice(0, 2)] + ', rebalanced to stay short';
  setTimeout(nextRotation, 1500);
}

// ===================== order book =====================
let previousRows = {};   // used to highlight rows that changed

// Group the orders of a tree by price: [{ price, qty, orders }], best price first.
function priceLevels(tree) {
  const levels = [];
  for (const item of inOrder(tree)) {
    const last = levels[levels.length - 1];
    if (last && last.price === item.node.p) {
      last.qty += item.node.q;
      last.orders++;
    } else {
      levels.push({ price: item.node.p, qty: item.node.q, orders: 1 });
    }
  }
  return levels;
}

function renderBook(buyTree, sellTree) {
  const sells = priceLevels(sellTree).slice(0, 8);
  const buys = priceLevels(buyTree).slice(0, 8);
  const biggest = Math.max(1, ...sells.concat(buys).map((l) => l.qty));
  const currentRows = {};

  function row(side, level) {
    const key = side + level.price;
    const value = level.qty + '/' + level.orders;
    currentRows[key] = value;
    const flash = previousRows[key] !== value ? ' flash' : '';
    const width = Math.round(100 * level.qty / biggest);   // depth bar
    return '<div class="row ' + side + flash + '"><span class="bar" style="width:' + width + '%"></span>' +
      '<span class="price">' + level.price + '</span><span>' + level.qty + '</span><span>' + level.orders + '</span></div>';
  }

  // sells are shown highest price on top, so reverse them
  const asks = sells.slice().reverse().map((l) => row('sell', l)).join('');
  const bids = buys.map((l) => row('buy', l)).join('');
  previousRows = currentRows;

  document.getElementById('asks').innerHTML = asks || '<div class="empty">no sell orders</div>';
  document.getElementById('bids').innerHTML = bids || '<div class="empty">no buy orders</div>';
  document.getElementById('spread').textContent =
    'Spread: ' + (sells.length && buys.length ? 'Rs ' + (sells[0].price - buys[0].price) : '-');
}

// ===================== trade feed + price line =====================
const recentPrices = [];   // last 50 trade prices

function addTrades(trades) {
  const feed = document.getElementById('feed');
  const time = new Date().toTimeString().slice(0, 8);
  for (const t of trades) {
    recentPrices.push(t.price);
    if (recentPrices.length > 50) recentPrices.shift();

    const line = document.createElement('div');
    line.className = 'new';
    line.innerHTML = '<span class="time">' + time + '</span> ' + esc(t.buyer) + ' bought ' + t.qty +
      ' NOVA shares from ' + esc(t.seller) + ' @ Rs ' + t.price;
    feed.prepend(line);   // newest on top
  }
  while (feed.children.length > 50) feed.lastChild.remove();

  const lastPrice = 'Rs ' + recentPrices[recentPrices.length - 1];
  document.getElementById('tkPrice').textContent = lastPrice;
  drawPriceLine();
}

// Set up a canvas for drawing and return its context and size.
function prepareCanvas(id) {
  const canvas = document.getElementById(id);
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth, height = canvas.clientHeight;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { ctx: ctx, width: width, height: height };
}

function drawPriceLine() {
  const { ctx, width, height } = prepareCanvas('spark');
  if (recentPrices.length < 2) return;   // a line needs two points
  let low = Math.min(...recentPrices), high = Math.max(...recentPrices);
  if (high === low) { high++; low--; }

  ctx.strokeStyle = '#111';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  recentPrices.forEach((price, i) => {
    const x = 4 + i * (width - 8) / (recentPrices.length - 1);
    const y = height - 4 - (price - low) / (high - low) * (height - 8);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();

  ctx.fillStyle = '#555';
  ctx.font = '10px Consolas, monospace';
  ctx.fillText(high, 2, 10);
  ctx.fillText(low, 2, height - 2);
}

// ===================== benchmark chart =====================
// Built from normal HTML boxes (not a canvas), so the text stays sharp at any zoom.
// bench.json is written by benchmark.cpp.
function drawBench(data) {
  // Log scale: each step up is 10 times bigger, so the small AVL bars stay visible.
  const biggest = Math.max(...data.map((d) => Math.max(d.avl, d.list)));
  const steps = Math.ceil(Math.log10(biggest));
  const label = (ms) => ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : ms.toFixed(1) + ' ms';
  const bar = (kind, ms) => '<div class="bar-col"><span>' + label(ms) + '</span>' +
    '<i class="' + kind + '" style="height:' + (100 * Math.log10(Math.max(ms, 1)) / steps) + '%"></i></div>';

  document.getElementById('bench').innerHTML = data.map((d) =>
    '<div class="group"><b>' + Math.round(d.list / d.avl) + 'x faster</b>' +
    '<div class="bars">' + bar('avl', d.avl) + bar('list', d.list) + '</div>' +
    '<small>' + (d.n / 1000) + 'k orders</small></div>').join('');
}

fetch('bench.json').then((r) => r.json()).then(drawBench);
