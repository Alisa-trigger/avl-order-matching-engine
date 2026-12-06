// engine.h - the matching engine. Uses ONLY three AVL trees for its data.
#ifndef ENGINE_H
#define ENGINE_H

#include <string>
#include <vector>
#include "avl.h"

struct Trade {
    std::string buyer, seller;
    int buyId, sellId, price, qty;
};

class Engine {
public:
    AVLTree buys;    // key (-price, time): best buyer = leftmost
    AVLTree sells;   // key (price, time):  best seller = leftmost
    AVLTree ids;     // key (id, 0):        find any order by id
    int nextId;
    long long clock;

    Engine() : nextId(1), clock(0) { ids.labelById = true; }

    // Free every order still resting in the book (the ID tree holds all of them).
    ~Engine() { freeAll(ids.getRoot()); }

    // Make all three trees write their rotations into the same log.
    void setRotationLog(std::vector<std::string>* log) {
        buys.rotationLog = log;
        sells.rotationLog = log;
        ids.rotationLog = log;
    }

    // Place an order. Returns the trades it caused. The new id goes into outId.
    std::vector<Trade> place(const std::string& name, char side, int price, int qty, int& outId) {
        std::vector<Trade> trades;

        Order* o = new Order;
        o->id = nextId++;
        o->name = name;
        o->side = side;
        o->price = price;
        o->qty = qty;
        o->time = clock++;
        outId = o->id;

        // Keep matching while we have quantity left and the best opposite order crosses.
        while (o->qty > 0) {
            Order* rest = (side == 'B') ? sells.best() : buys.best();   // best resting order
            if (rest == nullptr) break;
            bool crosses = (side == 'B') ? (o->price >= rest->price) : (o->price <= rest->price);
            if (!crosses) break;

            int q = (o->qty < rest->qty) ? o->qty : rest->qty;   // min of the two quantities

            Trade t;
            t.buyer  = (side == 'B') ? o->name : rest->name;
            t.seller = (side == 'B') ? rest->name : o->name;
            t.buyId  = (side == 'B') ? o->id : rest->id;
            t.sellId = (side == 'B') ? rest->id : o->id;
            t.price  = rest->price;      // trade happens at the RESTING order's price
            t.qty    = q;
            trades.push_back(t);

            o->qty -= q;
            rest->qty -= q;
            if (rest->qty == 0) {        // resting order fully filled: remove it everywhere
                removeFromBook(rest);
                delete rest;
            }
        }

        if (o->qty > 0) {                // leftover goes into the book
            if (side == 'B') buys.insert(Key(-o->price, o->time), o);
            else             sells.insert(Key(o->price, o->time), o);
            ids.insert(Key(o->id, 0), o);
        } else {
            delete o;                    // fully filled, never rested
        }
        return trades;
    }

    // Cancel by id. Returns false if there is no such order.
    bool cancel(int id) {
        Order* o = ids.find(Key(id, 0));
        if (o == nullptr) return false;
        removeFromBook(o);
        delete o;
        return true;
    }

private:
    // Remove an order from its side tree and the ID tree (does not delete it).
    void removeFromBook(Order* o) {
        if (o->side == 'B') buys.remove(Key(-o->price, o->time));
        else                sells.remove(Key(o->price, o->time));
        ids.remove(Key(o->id, 0));
    }

    void freeAll(Node* n) {
        if (n == nullptr) return;
        freeAll(n->left);
        freeAll(n->right);
        delete n->order;
    }
};

#endif
