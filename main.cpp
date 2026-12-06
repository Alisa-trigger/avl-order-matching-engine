// main.cpp - console front end of the engine.
// Reads one command per line on stdin, prints exactly one JSON line per command.
//   BUY <price> <qty> <name...>
//   SELL <price> <qty> <name...>
//   CANCEL <id>
//   STATE
#include <iostream>
#include <sstream>
#include <string>
#include <vector>
#include "engine.h"

using namespace std;

// Escape " and \ so a name can sit inside a JSON string.
string esc(const string& s) {
    string r;
    for (size_t i = 0; i < s.size(); i++) {
        if (s[i] == '"' || s[i] == '\\') r += '\\';
        r += s[i];
    }
    return r;
}

// Turn a tree into nested JSON (recursive, pre-order).
string treeJson(Node* n) {
    if (n == nullptr) return "null";
    Order* o = n->order;
    string s = "{\"id\":" + to_string(o->id);
    s += ",\"p\":" + to_string(o->price);
    s += ",\"q\":" + to_string(o->qty);
    s += ",\"n\":\"" + esc(o->name) + "\"";
    s += ",\"s\":\"" + string(1, o->side) + "\"";
    s += ",\"h\":" + to_string(n->height);
    s += ",\"l\":" + treeJson(n->left);
    s += ",\"r\":" + treeJson(n->right) + "}";
    return s;
}

string tradesJson(const vector<Trade>& trades) {
    string s = "[";
    for (size_t i = 0; i < trades.size(); i++) {
        const Trade& t = trades[i];
        if (i > 0) s += ",";
        s += "{\"buyer\":\"" + esc(t.buyer) + "\",\"seller\":\"" + esc(t.seller) + "\"";
        s += ",\"buyId\":" + to_string(t.buyId) + ",\"sellId\":" + to_string(t.sellId);
        s += ",\"price\":" + to_string(t.price) + ",\"qty\":" + to_string(t.qty) + "}";
    }
    return s + "]";
}

string rotationsJson(const vector<string>& log) {
    string s = "[";
    for (size_t i = 0; i < log.size(); i++) {
        if (i > 0) s += ",";
        s += "\"" + esc(log[i]) + "\"";
    }
    return s + "]";
}

// Build the full reply line.
string reply(Engine& e, const string& event, const vector<Trade>& trades, const vector<string>& rot) {
    return "{\"event\":" + event + ",\"trades\":" + tradesJson(trades) +
           ",\"rotations\":" + rotationsJson(rot) +
           ",\"buy\":" + treeJson(e.buys.getRoot()) +
           ",\"sell\":" + treeJson(e.sells.getRoot()) +
           ",\"ids\":" + treeJson(e.ids.getRoot()) + "}";
}

string errorEvent(const string& msg) {
    return "{\"type\":\"error\",\"msg\":\"" + esc(msg) + "\"}";
}

int main() {
    Engine engine;
    vector<string> rotLog;
    engine.setRotationLog(&rotLog);

    string line;
    while (getline(cin, line)) {
        rotLog.clear();
        vector<Trade> trades;
        istringstream in(line);
        string cmd;
        in >> cmd;

        if (cmd == "BUY" || cmd == "SELL") {
            long long price = 0, qty = 0;
            in >> price >> qty;
            string name;
            getline(in, name);                       // rest of the line = trader name
            size_t start = name.find_first_not_of(" \t\r");
            name = (start == string::npos) ? "" : name.substr(start);
            size_t end = name.find_last_not_of(" \t\r");
            if (end != string::npos) name = name.substr(0, end + 1);
            if (name.empty()) name = "anon";

            if (price <= 0 || qty <= 0 || price > 1000000 || qty > 1000000) {
                cout << reply(engine, errorEvent("price and qty must be positive"), trades, rotLog) << endl;
            } else {
                int id = 0;
                char side = (cmd == "BUY") ? 'B' : 'S';
                trades = engine.place(name, side, (int)price, (int)qty, id);
                string ev = "{\"type\":\"order\",\"id\":" + to_string(id) + ",\"side\":\"" + string(1, side) +
                            "\",\"price\":" + to_string(price) + ",\"qty\":" + to_string(qty) +
                            ",\"name\":\"" + esc(name) + "\"}";
                cout << reply(engine, ev, trades, rotLog) << endl;
            }
        } else if (cmd == "CANCEL") {
            int id = 0;
            in >> id;
            bool ok = engine.cancel(id);
            string ev = "{\"type\":\"cancel\",\"id\":" + to_string(id) + ",\"ok\":" + (ok ? "true" : "false") + "}";
            cout << reply(engine, ev, trades, rotLog) << endl;
        } else if (cmd == "STATE") {
            cout << reply(engine, "{\"type\":\"state\"}", trades, rotLog) << endl;
        } else {
            cout << reply(engine, errorEvent("unknown command"), trades, rotLog) << endl;
        }
    }
    return 0;
}
