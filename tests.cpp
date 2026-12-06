// tests.cpp - unit tests. Prints PASS/FAIL lines, returns non-zero if any fail.
#include <iostream>
#include <vector>
#include <string>
#include <cmath>
#include <cstdlib>
#include <random>
#include "avl.h"
#include "engine.h"

using namespace std;

int passed = 0;
int failed = 0;

void check(bool ok, const string& name) {
    if (ok) { cout << "PASS: " << name << endl; passed++; }
    else    { cout << "FAIL: " << name << endl; failed++; }
}

// ---------- AVL tests ----------

// Inserts the given prices (as sell-tree keys) and returns the rotation log.
vector<string> insertPrices(const vector<int>& prices) {
    AVLTree t;
    vector<string> log;
    t.rotationLog = &log;
    vector<Order*> orders;
    for (size_t i = 0; i < prices.size(); i++) {
        Order* o = new Order{(int)i + 1, "T", 'S', prices[i], 1, (long long)i};
        orders.push_back(o);
        t.insert(Key(prices[i], i), o);
    }
    bool valid = t.isValid();
    for (size_t i = 0; i < orders.size(); i++) delete orders[i];
    if (!valid) log.push_back("INVALID");
    return log;
}

void testRotation(const vector<int>& prices, const string& kind) {
    vector<string> log = insertPrices(prices);
    bool ok = (log.size() == 1 && log[0].find(kind) == 0);
    check(ok, "rotation " + kind + " triggered");
}

void testRandomAVL() {
    AVLTree t;
    mt19937 rng(42);
    vector<Key> keys;           // keys currently in the tree
    vector<Order*> orders;      // matching orders (so we can delete them later)
    bool allValid = true;
    long long counter = 0;

    for (int op = 1; op <= 20000; op++) {
        bool doInsert = keys.empty() || (rng() % 100 < 60);
        if (doInsert) {
            Key k((long long)(rng() % 100000), counter);
            Order* o = new Order{(int)counter, "T", 'S', (int)k.first, 1, counter};
            counter++;
            t.insert(k, o);
            keys.push_back(k);
            orders.push_back(o);
        } else {
            size_t i = rng() % keys.size();
            t.remove(keys[i]);
            delete orders[i];
            keys[i] = keys.back();   keys.pop_back();
            orders[i] = orders.back(); orders.pop_back();
        }
        if (op % 500 == 0 && !t.isValid()) allValid = false;
    }
    check(allValid, "20000 random inserts/deletes keep tree valid");
    check(t.isValid() && t.size == (int)keys.size(), "size matches after random ops");

    // find() must find every key still stored
    bool allFound = true;
    for (size_t i = 0; i < keys.size(); i++)
        if (t.find(keys[i]) != orders[i]) allFound = false;
    check(allFound, "find() locates every remaining key");

    double limit = 1.45 * log2((double)t.size + 2);
    check(t.height() <= limit, "height <= 1.45*log2(n) (height " + to_string(t.height()) +
          ", n " + to_string(t.size) + ")");

    for (size_t i = 0; i < orders.size(); i++) delete orders[i];
}

// ---------- Engine tests ----------
void testEngine() {
    int id;
    {   // buy matches the LOWEST sell first, at the resting price
        Engine e;
        e.place("S1", 'S', 103, 5, id);
        e.place("S2", 'S', 101, 5, id);
        vector<Trade> t = e.place("Ali", 'B', 105, 3, id);
        check(t.size() == 1 && t[0].seller == "S2" && t[0].price == 101 && t[0].qty == 3,
              "buy matches lowest sell first at resting price");
    }
    {   // partial fill leaves correct qty
        Engine e;
        e.place("Sara", 'S', 100, 10, id);
        e.place("Ali", 'B', 100, 4, id);
        Order* rest = e.sells.best();
        check(rest != nullptr && rest->qty == 6 && e.buys.size == 0, "partial fill leaves remaining qty 6");
        vector<Trade> t = e.place("Bob", 'B', 100, 10, id);   // takes 6, 4 left resting
        check(t.size() == 1 && t[0].qty == 6 && e.buys.best()->qty == 4 && e.sells.size == 0,
              "incoming partial fill rests the rest");
    }
    {   // one buy sweeps two price levels
        Engine e;
        e.place("Sara", 'S', 102, 5, id);
        e.place("Bilal", 'S', 101, 5, id);
        vector<Trade> t = e.place("Ali", 'B', 105, 8, id);
        check(t.size() == 2 && t[0].price == 101 && t[0].qty == 5 && t[1].price == 102 && t[1].qty == 3
              && e.sells.best()->qty == 2 && e.buys.size == 0, "one buy sweeps two price levels");
    }
    {   // same price: earlier order wins
        Engine e;
        e.place("First", 'S', 100, 5, id);
        e.place("Second", 'S', 100, 5, id);
        vector<Trade> t = e.place("Ali", 'B', 100, 5, id);
        check(t.size() == 1 && t[0].seller == "First" && e.sells.best()->name == "Second",
              "time priority at same price");
    }
    {   // cancel removes from side tree AND id tree; second cancel fails
        Engine e;
        int bid;
        e.place("Ali", 'B', 90, 5, bid);
        check(e.buys.size == 1 && e.ids.size == 1, "order rests in buy tree and id tree");
        check(e.cancel(bid), "cancel succeeds");
        check(e.buys.size == 0 && e.ids.size == 0 && e.ids.find(Key(bid, 0)) == nullptr,
              "cancel removes from side tree and id tree");
        check(!e.cancel(bid), "cancelling twice fails");
    }
    {   // no trade when prices do not cross
        Engine e;
        e.place("Sara", 'S', 105, 5, id);
        vector<Trade> t = e.place("Ali", 'B', 100, 5, id);
        check(t.empty() && e.buys.size == 1 && e.sells.size == 1, "no trade when prices do not cross");
    }
    {   // trees stay valid after many random orders
        Engine e;
        mt19937 rng(5);
        for (int i = 0; i < 5000; i++) {
            if (rng() % 10 == 0 && e.nextId > 1) e.cancel(1 + rng() % (e.nextId - 1));
            else e.place("T", rng() % 2 ? 'B' : 'S', 95 + rng() % 11, 1 + rng() % 5, id);
        }
        check(e.buys.isValid() && e.sells.isValid() && e.ids.isValid()
              && e.ids.size == e.buys.size + e.sells.size, "engine trees valid after random flow");
    }
}

int main() {
    testEngine();
    testRotation({30, 20, 10}, "LL");
    testRotation({10, 20, 30}, "RR");
    testRotation({30, 10, 20}, "LR");
    testRotation({10, 30, 20}, "RL");
    testRandomAVL();

    cout << "----" << endl;
    cout << "Passed: " << passed << "  Failed: " << failed << endl;
    return failed == 0 ? 0 : 1;
}
