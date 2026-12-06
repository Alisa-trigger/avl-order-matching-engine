// benchmark.cpp - AVL engine vs a naive engine built on two sorted linked lists.
#include <iostream>
#include <iomanip>
#include <fstream>
#include <list>
#include <vector>
#include <string>
#include <random>
#include <chrono>
#include "engine.h"

using namespace std;

// ---------- Naive engine: two sorted std::list, best order at the FRONT ----------
class NaiveEngine {
public:
    list<Order*> buys;    // highest price first, then earliest
    list<Order*> sells;   // lowest price first, then earliest
    int nextId;
    long long clock;

    NaiveEngine() : nextId(1), clock(0) {}
    ~NaiveEngine() {
        for (list<Order*>::iterator it = buys.begin(); it != buys.end(); ++it) delete *it;
        for (list<Order*>::iterator it = sells.begin(); it != sells.end(); ++it) delete *it;
    }

    void place(char side, int price, int qty) {
        Order* o = new Order{nextId++, "T", side, price, qty, clock++};
        list<Order*>& opp = (side == 'B') ? sells : buys;
        while (o->qty > 0 && !opp.empty()) {
            Order* rest = opp.front();                       // best order: O(1)
            bool crosses = (side == 'B') ? (o->price >= rest->price) : (o->price <= rest->price);
            if (!crosses) break;
            int q = (o->qty < rest->qty) ? o->qty : rest->qty;
            o->qty -= q;
            rest->qty -= q;
            if (rest->qty == 0) { opp.pop_front(); delete rest; }
        }
        if (o->qty == 0) { delete o; return; }
        // Walk the list to find the sorted spot: O(n). Equal prices go AFTER older orders.
        list<Order*>& mine = (side == 'B') ? buys : sells;
        list<Order*>::iterator it = mine.begin();
        while (it != mine.end()) {
            bool before = (side == 'B') ? (o->price > (*it)->price) : (o->price < (*it)->price);
            if (before) break;
            ++it;
        }
        mine.insert(it, o);
    }

    // Cancel walks both lists: O(n).
    void cancel(int id) {
        for (list<Order*>::iterator it = buys.begin(); it != buys.end(); ++it)
            if ((*it)->id == id) { delete *it; buys.erase(it); return; }
        for (list<Order*>::iterator it = sells.begin(); it != sells.end(); ++it)
            if ((*it)->id == id) { delete *it; sells.erase(it); return; }
    }
};

// One command of the test stream.
struct Cmd {
    bool isCancel;
    char side;
    int price, qty, cancelId;
};

vector<Cmd> makeCommands(int n) {
    mt19937 rng(7);                       // fixed seed: both engines get the same stream
    vector<Cmd> cmds;
    int orderCount = 0;                   // ids handed out so far (ids start at 1)
    for (int i = 0; i < n; i++) {
        Cmd c;
        if (orderCount > 0 && rng() % 10 == 0) {          // ~10% cancels
            c.isCancel = true;
            c.cancelId = 1 + rng() % orderCount;
            c.side = 'B'; c.price = 0; c.qty = 0;
        } else {
            c.isCancel = false;
            c.cancelId = 0;
            c.side = (rng() % 2) ? 'B' : 'S';
            c.price = (c.side == 'B') ? 900 + rng() % 106 : 995 + rng() % 106;   // 900-1005 / 995-1100
            c.qty = 1 + rng() % 50;
            orderCount++;
        }
        cmds.push_back(c);
    }
    return cmds;
}

double runAVL(const vector<Cmd>& cmds) {
    Engine e;
    int id;
    chrono::steady_clock::time_point start = chrono::steady_clock::now();
    for (size_t i = 0; i < cmds.size(); i++) {
        if (cmds[i].isCancel) e.cancel(cmds[i].cancelId);
        else e.place("T", cmds[i].side, cmds[i].price, cmds[i].qty, id);
    }
    chrono::steady_clock::time_point end = chrono::steady_clock::now();
    return chrono::duration<double, milli>(end - start).count();
}

double runList(const vector<Cmd>& cmds) {
    NaiveEngine e;
    chrono::steady_clock::time_point start = chrono::steady_clock::now();
    for (size_t i = 0; i < cmds.size(); i++) {
        if (cmds[i].isCancel) e.cancel(cmds[i].cancelId);
        else e.place(cmds[i].side, cmds[i].price, cmds[i].qty);
    }
    chrono::steady_clock::time_point end = chrono::steady_clock::now();
    return chrono::duration<double, milli>(end - start).count();
}

int main() {
    int sizes[3] = {10000, 50000, 100000};
    cout << "list version takes ~1 minute, this is expected" << endl << endl;
    cout << left << setw(9) << "orders" << setw(12) << "AVL ms" << setw(14) << "AVL us/order"
         << setw(12) << "list ms" << setw(14) << "list us/order" << "speedup" << endl;

    string json = "[";
    for (int k = 0; k < 3; k++) {
        int n = sizes[k];
        vector<Cmd> cmds = makeCommands(n);
        double avl = runAVL(cmds);
        double lst = runList(cmds);
        cout << fixed << setprecision(2) << left << setw(9) << n << setw(12) << avl
             << setw(14) << avl * 1000 / n << setw(12) << lst << setw(14) << lst * 1000 / n
             << setprecision(0) << lst / avl << "x" << endl;
        if (k > 0) json += ",";
        json += "{\"n\":" + to_string(n) + ",\"avl\":" + to_string(avl) + ",\"list\":" + to_string(lst) + "}";
    }
    json += "]";

    ofstream out("public/bench.json");
    if (!out) { cout << "could not write public/bench.json (create the public folder first)" << endl; return 1; }
    out << json << endl;
    cout << "wrote public/bench.json" << endl;
    return 0;
}
