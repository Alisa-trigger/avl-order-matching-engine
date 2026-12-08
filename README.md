# AVL Order Matching Engine

A mini stock-exchange **order matching engine** whose core runs entirely on **AVL trees** (written from scratch, with all four rotations). It always knows the best buy and best sell price while orders arrive, partially fill and get cancelled, in O(log n) per operation. A live web screen shows the trees rotating in real time, and classmates can trade from their phones by scanning a QR code.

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





1. Push this repo to GitHub (see the commands in the project chat, repo `Alisa-trigger/avl-order-matching-engine`).
2. On https://render.com: **New -> Web Service -> connect the GitHub repo**.
3. Runtime: **Docker**, Instance type: **Free**. Click **Create Web Service**.
4. When it is live, copy the `https://....onrender.com` URL. The QR code on the main screen uses the request host automatically, so it points to `https://<your-app>.onrender.com/phone.html`.
