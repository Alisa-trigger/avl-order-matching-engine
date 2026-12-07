// common.js - small helpers used by both the main screen and the phone page.

// Make text safe to put inside HTML.
function esc(text) {
  const codes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  return String(text).replace(/[&<>"]/g, (c) => codes[c]);
}

// The leftmost node of a tree = the best order. Returns null for an empty tree.
function leftmost(tree) {
  while (tree && tree.l) tree = tree.l;
  return tree;
}

// In-order walk of a tree sent by the engine: gives the nodes from best to worst.
// x = position in sorted order, depth = level, parent = id of the parent (0 for the root).
function inOrder(tree) {
  const list = [];
  function walk(node, depth, parent) {
    if (!node) return;
    walk(node.l, depth + 1, node.id);
    list.push({ node: node, x: list.length, depth: depth, parent: parent });
    walk(node.r, depth + 1, node.id);
  }
  walk(tree, 0, 0);
  return list;
}

// Open the WebSocket, and reconnect 2 seconds after it drops.
// onMessage is called with every message from the server. Returns { send }.
function connectToServer(onMessage) {
  let socket;
  function open() {
    const protocol = location.protocol === 'https:' ? 'wss://' : 'ws://';
    socket = new WebSocket(protocol + location.host);
    const dot = document.getElementById('dot');
    socket.onopen = () => { dot.classList.add('ok'); send({ type: 'hello' }); };
    socket.onclose = () => { dot.classList.remove('ok'); setTimeout(open, 2000); };
    socket.onmessage = (event) => onMessage(JSON.parse(event.data));
  }
  // Returns false if we are not connected right now.
  function send(message) {
    if (socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  }
  open();
  return { send: send };
}
