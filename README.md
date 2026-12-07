# AVL Order Matching Engine

A mini stock-exchange **order matching engine** whose core runs entirely on **AVL trees** (written from scratch, with all four rotations). It always knows the best buy and best sell price while orders arrive, partially fill and get cancelled, in O(log n) per operation. A live web screen shows the trees rotating in real time, and classmates can trade from their phones by scanning a QR code.

**Team:** Amber Shazad (003837) and Fatima Saher (007722)
**Course:** Data Structures and Algorithms, International Islamic University Islamabad

**Live demo:** _(fill in after deploying, e.g. https://avl-order-matching-engine.onrender.com)_
Free instances sleep when idle, so **open the site 2-3 minutes before the presentation** to wake it up.

## Build and run

```
g++ -O2 -Wall -std=c++17 -static tests.cpp -o tests && ./tests
g++ -O2 -Wall -std=c++17 -static benchmark.cpp -o benchmark && ./benchmark
g++ -O2 -Wall -std=c++17 -static main.cpp -o engine
npm install
npm start      # (or npm run dev) -> http://localhost:3000
```

On Windows run `.\tests`, `.\benchmark`. `-static` is needed on some MinGW installs. `benchmark` needs the `public/` folder (already in the repo) and takes about a minute (the linked-list version is slow, that is the point). `public/bench.json` is committed so the website does not need to run it.
The engine also works by hand: run `./engine` and type `BUY 105 8 Ali`, `SELL 101 5 Bilal`, `CANCEL 1`, `STATE`.
`npm start` then `node e2e.js` is a quick end-to-end check with 3 WebSocket clients (run it on a freshly started server). Bots are OFF until you press the Bots button; Reset empties the order book.

## The three trees

| Tree | Key | Best order |
|---|---|---|
| Buy | `(-price, time)` | leftmost node = highest price, earliest first |
| Sell | `(price, time)` | leftmost node = lowest price, earliest first |
| Order ID | `(id, 0)` | search by id, used for cancel |

All three store pointers to the same `Order`. No other data structure holds engine data.

## Complexity

| Operation | AVL engine | Sorted linked list |
|---|---|---|
| Insert order | O(log n) | O(n) (walk to the spot) |
| Best price | O(log n) (go left) | O(1) (front) |
| Match / remove | O(log n) | O(n) in the worst case (needs removal by search) |
| Cancel by id | O(log n) | O(n) (walk both lists) |
| Space | O(n) | O(n) |

## Benchmark results (this machine)

| Orders | AVL ms | AVL us/order | List ms | List us/order | Speedup |
|---|---|---|---|---|---|
| 10,000 | 10.4 | 1.04 | 79.8 | 7.98 | 8x |
| 50,000 | 31.0 | 0.62 | 3,136 | 62.7 | 101x |
| 100,000 | 69.6 | 0.70 | 16,635 | 166 | 239x |

The gap grows with the book size, which is the O(log n) vs O(n) difference. Numbers vary by machine.

## Viva cheat sheet

**Why negate the buy price?** The best buyer is the *highest* price, but a BST's leftmost node is the *smallest* key. Storing `-price` flips the order, so the best buyer is also the leftmost node. Then one `AVLTree` class serves all three trees and "best" is always "go left".

**Why does `(price, time)` remove the need for a queue?** Keys compare price first, then arrival time. Orders at the same price sit next to each other in arrival order, so the leftmost one is the oldest at the best price. That is price-time priority without a separate FIFO queue.

**Rotations** (a node is too tall on one side, balance factor outside -1..1):
- **LL** (left-left): e.g. insert 30, 20, 10. Left child is too tall on its left side. One **right rotation** at 30 makes 20 the root.
- **RR**: insert 10, 20, 30. One **left rotation** at 10 makes 20 the root.
- **LR**: insert 30, 10, 20. Left child leans right. **Left rotation** on the child (10), turning it into LL, then a **right rotation** at 30.
- **RL**: insert 10, 30, 20. Right child leans left. **Right rotation** on the child (30), turning it into RR, then a **left rotation** at 10.

**Partial fill, step by step.** Resting: SELL 5 @ 101 (Bilal), SELL 5 @ 102 (Sara). Ali sends BUY 8 @ 105.
1. Best sell = leftmost = 101 (Bilal). 105 >= 101, so they trade min(8,5)=5 **at 101** (the resting price). Ali has 3 left, Bilal has 0, so Bilal is removed from the sell tree and the ID tree and deleted.
2. Best sell is now 102 (Sara). Trade min(3,5)=3 at 102. Ali has 0 left, so he is never inserted. Sara has 2 left and stays in the book (partial fill).

**Why is cancel O(log n)?** The ID tree finds the order by id in O(log n). The order stores its price and time, so we rebuild its key and remove it from the side tree in O(log n) and from the ID tree in O(log n). Total O(log n).

**Why is the linked list O(n)?** A list has no ordering structure to search: inserting must walk node by node to find the sorted position, and cancel must walk the list looking for the id. Each step is one pointer hop, so n orders means up to n hops.

## Files

**Core (learn these for the viva)**
- `avl.h` AVL tree
- `engine.h` matching engine
- `main.cpp` reads commands, prints JSON
- `tests.cpp` unit tests, `benchmark.cpp` AVL vs linked list

**Web**
- `server.js` Node server (ws), `e2e.js` end-to-end check
- `public/index.html` + `index.css` main screen
- `public/tree.js` draws and animates a tree
- `public/panels.js` rotation banner, order book, trade feed, chart
- `public/main.js` tabs, tooltip, help, QR, server messages
- `public/phone.html` + `phone.css` + `phone.js` phone page
- `public/common.js` helpers shared by both pages
- `public/qrcode.min.js` third-party QR code library (not written by us)

## Deploy on Render (Docker)

1. Push this repo to GitHub (see the commands in the project chat, repo `Alisa-trigger/avl-order-matching-engine`).
2. On https://render.com: **New -> Web Service -> connect the GitHub repo**.
3. Runtime: **Docker**, Instance type: **Free**. Click **Create Web Service**.
4. When it is live, copy the `https://....onrender.com` URL. The QR code on the main screen uses the request host automatically, so it points to `https://<your-app>.onrender.com/phone.html`.
