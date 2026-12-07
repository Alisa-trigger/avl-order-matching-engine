// tree.js - draws one AVL tree as circles and lines, and animates it.
// SVG is used (not a canvas) so the picture stays sharp at any zoom level.
//
// How the animation works:
//   Every node remembers where it STARTS (fromX, fromY) and where it must END (toX, toY).
//   Each frame we place it part of the way between the two, so after a rotation
//   the nodes slide into their new places.

const ANIM_MS = 500;   // length of one animation

// value part of the way from a to b (t = 0 gives a, t = 1 gives b)
function between(a, b, t) { return a + (b - a) * t; }

// Make an SVG element with the given attributes and add it to a parent.
function svgElement(tag, attributes, parent) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  parent.appendChild(element);
  return element;
}

class TreeView {
  constructor(svg, infoElement) {
    this.svg = svg;
    this.info = infoElement;   // the "nodes | height" line above the tree
    this.edgeLayer = svgElement('g', {}, svg);   // lines go first, so circles cover their ends
    this.nodeLayer = svgElement('g', {}, svg);
    this.nodes = {};           // order id -> node being drawn
    this.pos = {};             // order id -> where it is right now
    this.tree = null;
    this.byId = false;         // true when showing the Order ID tree
    this.start = 0;            // time the current animation began
    this.settled = false;      // true when nothing is moving
    this.width = 0;
    this.height = 0;
    this.radius = 30;
  }

  // Remove everything (used when switching between tabs).
  clear() {
    this.nodes = {};
    this.pos = {};
    this.tree = null;
    this.edgeLayer.replaceChildren();
    this.nodeLayer.replaceChildren();
  }

  // The drawing area changed size: lay out again without animation.
  resize() {
    this.width = this.svg.clientWidth;
    this.height = this.svg.clientHeight;
    this.update(this.tree, this.byId);
    this.start = 0;   // 0 = long ago, so the animation counts as finished
  }

  // How far the animation has got: 0 to 1, slowing down near the end.
  progress(now) {
    const t = Math.max(0, Math.min(1, (now - this.start) / ANIM_MS));
    return t * (2 - t);
  }

  // Receive a new tree from the server and set up the animation towards it.
  update(tree, byId) {
    this.tree = tree;
    this.byId = byId;
    this.freeze(performance.now());
    this.layout(inOrder(tree));
    this.start = performance.now();
    this.settled = false;

    const count = inOrder(tree).length;
    this.info.textContent = 'nodes: ' + count + ' | height: ' + (tree ? tree.h : 0) +
      ' | log2(N): ' + (count ? Math.log2(count).toFixed(1) : '0');
  }

  // Make the current on-screen state the starting point of the next animation.
  // Every node is marked "removed" until layout() sees it again.
  freeze(now) {
    const t = this.progress(now);
    for (const n of Object.values(this.nodes)) {
      n.fromX = between(n.fromX, n.toX, t);
      n.fromY = between(n.fromY, n.toY, t);
      n.fromAlpha = between(n.fromAlpha, n.removed ? 0 : 1, t);
      n.removed = true;
    }
  }

  // Work out where every node should end up: x from sorted order, y from depth.
  layout(list) {
    const count = Math.max(list.length, 1);
    const maxDepth = Math.max(0, ...list.map((item) => item.depth));
    const stepX = Math.max(this.width - 24, 100) / count;
    const top = 48;
    const stepY = Math.max(24, Math.min(100, (this.height - top - 40) / Math.max(maxDepth, 1)));
    // Nodes on one level are at least 2 positions apart, so a circle may be almost 1 step in radius.
    this.radius = Math.max(8, Math.min(34, stepX * 0.9, stepY * 0.42));
    const margin = Math.max(12, this.radius + 4 - stepX / 2);   // keep end nodes on screen
    const spacing = Math.max(this.width - 2 * margin, 100) / count;

    const best = leftmost(this.tree);
    for (const item of list) {
      const order = item.node;
      const x = margin + (item.x + 0.5) * spacing;
      const y = top + item.depth * stepY;
      let n = this.nodes[order.id];
      if (!n) {   // a new order: it fades in at its final place
        n = this.nodes[order.id] = { fromX: x, fromY: y, fromAlpha: 0 };
        n.line = svgElement('line', { class: 'edge' }, this.edgeLayer);
        n.group = svgElement('g', {}, this.nodeLayer);
      }
      Object.assign(n, {
        toX: x, toY: y, removed: false, parent: item.parent,
        id: order.id, name: order.n, price: order.p, qty: order.q, side: order.s,
        best: !this.byId && order.id === best.id
      });
      this.paintNode(n);
    }
  }

  // Draw what is inside one node: a circle and its text, centred on (0, 0).
  paintNode(n) {
    const r = this.radius;
    n.group.replaceChildren();
    n.group.setAttribute('class', 'node ' + (n.best ? 'best' : n.side === 'B' ? 'buy' : 'sell'));
    n.group.dataset.id = n.id;
    svgElement('circle', { r: r }, n.group);

    const text = (value, y, size, cls) => {
      svgElement('text', { y: y, 'font-size': size, class: cls || '' }, n.group).textContent = value;
    };
    if (r >= 28) {          // three lines: name, price, shares
      const name = this.byId ? '#' + n.id : n.name;
      text(name.length > 9 ? name.slice(0, 8) + '..' : name, -r * 0.45, 11);
      text('Rs ' + n.price, 1, 15, 'strong');
      text(n.qty + ' sh', r * 0.52, 11);
    } else {                // small circle: only the price (or #id)
      text(this.byId ? '#' + n.id : n.price, 0, Math.max(8, Math.min(13, r * 0.75)), 'strong');
    }
    if (n.best) text('BEST', -r - 9, 11, 'strong badge');
  }

  // Move everything to where it should be at this moment.
  draw(now) {
    if (this.settled) return;
    const t = this.progress(now);

    this.pos = {};
    for (const [id, n] of Object.entries(this.nodes)) {
      if (n.removed && t >= 1) {   // fade-out finished
        n.group.remove();
        n.line.remove();
        delete this.nodes[id];
        continue;
      }
      const x = between(n.fromX, n.toX, t);
      const y = between(n.fromY, n.toY, t);
      this.pos[id] = { x: x, y: y };
      n.group.setAttribute('transform', 'translate(' + x + ',' + y + ')');
      n.group.setAttribute('opacity', between(n.fromAlpha, n.removed ? 0 : 1, t));
    }

    // line from every node up to its parent
    for (const [id, n] of Object.entries(this.nodes)) {
      const child = this.pos[id], parent = this.pos[n.parent];
      const visible = !n.removed && parent;
      n.line.setAttribute('visibility', visible ? 'visible' : 'hidden');
      if (!visible) continue;
      n.line.setAttribute('x1', parent.x);
      n.line.setAttribute('y1', parent.y);
      n.line.setAttribute('x2', child.x);
      n.line.setAttribute('y2', child.y);
    }
    this.settled = t >= 1;
  }

  // Which order does this element belong to? Used for the tooltip.
  nodeFor(element) {
    const group = element.closest('g.node');
    return group ? this.nodes[group.dataset.id] : null;
  }
}
