// avl.h - AVL tree written from scratch (no STL tree/heap used).
// One class is used for all three trees of the engine (Buy, Sell, Order ID).
#ifndef AVL_H
#define AVL_H

#include <string>
#include <vector>
#include <utility>

// One order. The trees store pointers to the same Order object.
struct Order {
    int id;
    std::string name;   // trader name, e.g. "Ali"
    char side;          // 'B' = buy, 'S' = sell
    int price;          // integer rupees
    int qty;            // remaining quantity
    long long time;     // arrival counter: 0, 1, 2, ... (smaller = earlier)
};

// Keys are compared lexicographically (first number, then second number).
typedef std::pair<long long, long long> Key;

struct Node {
    Key key;
    Order* order;
    Node* left;
    Node* right;
    int height;   // height of the subtree rooted here (leaf = 1)
};

class AVLTree {
public:
    int size;                                    // number of nodes
    std::vector<std::string>* rotationLog;       // if set, rotations are recorded here
    bool labelById;                              // true: label is "#id", false: label is price

    AVLTree() : size(0), rotationLog(nullptr), labelById(false), root(nullptr) {}
    ~AVLTree() { destroy(root); }   // frees nodes only, NOT the Orders (engine owns them)

    Node* getRoot() { return root; }
    int height() { return h(root); }

    void insert(Key key, Order* order) {
        root = insertNode(root, key, order);
    }

    void remove(Key key) {
        root = removeNode(root, key);
    }

    // Search for a key. Returns nullptr if it is not in the tree.
    Order* find(Key key) {
        Node* cur = root;
        while (cur != nullptr) {
            if (key < cur->key) cur = cur->left;
            else if (cur->key < key) cur = cur->right;
            else return cur->order;
        }
        return nullptr;
    }

    // Best order = leftmost node (smallest key). nullptr if tree is empty.
    Order* best() {
        if (root == nullptr) return nullptr;
        Node* cur = root;
        while (cur->left != nullptr) cur = cur->left;
        return cur->order;
    }

    // Checks BST order, stored heights and balance factor at every node.
    bool isValid() {
        return check(root, nullptr, nullptr) != -1;
    }

private:
    Node* root;

    // ---------- small helpers ----------
    int h(Node* n) { return n == nullptr ? 0 : n->height; }

    int maxOf(int a, int b) { return a > b ? a : b; }

    void updateHeight(Node* n) { n->height = 1 + maxOf(h(n->left), h(n->right)); }

    // balance factor = height(left) - height(right)
    int balance(Node* n) { return n == nullptr ? 0 : h(n->left) - h(n->right); }

    void destroy(Node* n) {
        if (n == nullptr) return;
        destroy(n->left);
        destroy(n->right);
        delete n;
    }

    // Record a rotation in the log (if logging is on).
    void logRotation(const char* kind, Node* n) {
        if (rotationLog == nullptr) return;
        std::string label;
        if (labelById) label = "#" + std::to_string(n->order->id);
        else label = std::to_string(n->order->price);
        rotationLog->push_back(std::string(kind) + " rotation at " + label);
    }

    // ---------- rotations ----------
    // Right rotation: the left child y becomes the new top.
    // x goes down to the right of y, and y's old right subtree becomes x's left subtree.
    Node* rotateRight(Node* x) {
        Node* y = x->left;
        x->left = y->right;
        y->right = x;
        updateHeight(x);   // x is lower now, so fix it first
        updateHeight(y);
        return y;          // y is the new root of this subtree
    }

    // Left rotation: the right child y becomes the new top.
    // x goes down to the left of y, and y's old left subtree becomes x's right subtree.
    Node* rotateLeft(Node* x) {
        Node* y = x->right;
        x->right = y->left;
        y->left = x;
        updateHeight(x);
        updateHeight(y);
        return y;
    }

    // Fix node n if it is out of balance. Returns the new root of this subtree.
    Node* rebalance(Node* n) {
        updateHeight(n);
        int b = balance(n);

        if (b > 1) {                              // left side is too tall
            if (balance(n->left) >= 0) {          // LL case: one right rotation
                logRotation("LL", n);
                return rotateRight(n);
            }
            logRotation("LR", n);                 // LR case: left on child, then right
            n->left = rotateLeft(n->left);
            return rotateRight(n);
        }
        if (b < -1) {                             // right side is too tall
            if (balance(n->right) <= 0) {         // RR case: one left rotation
                logRotation("RR", n);
                return rotateLeft(n);
            }
            logRotation("RL", n);                 // RL case: right on child, then left
            n->right = rotateRight(n->right);
            return rotateLeft(n);
        }
        return n;   // already balanced
    }

    // ---------- insert / delete ----------
    Node* insertNode(Node* n, Key key, Order* order) {
        if (n == nullptr) {
            Node* fresh = new Node;
            fresh->key = key;
            fresh->order = order;
            fresh->left = nullptr;
            fresh->right = nullptr;
            fresh->height = 1;
            size++;
            return fresh;
        }
        if (key < n->key) n->left = insertNode(n->left, key, order);
        else if (n->key < key) n->right = insertNode(n->right, key, order);
        else return n;   // same key already exists: ignore
        return rebalance(n);
    }

    Node* removeNode(Node* n, Key key) {
        if (n == nullptr) return nullptr;   // key not found

        if (key < n->key) {
            n->left = removeNode(n->left, key);
        } else if (n->key < key) {
            n->right = removeNode(n->right, key);
        } else {
            // found the node to delete
            if (n->left == nullptr || n->right == nullptr) {
                // 0 or 1 child: replace the node by its child
                Node* child = (n->left != nullptr) ? n->left : n->right;
                delete n;
                size--;
                return child;   // (no rebalance needed here, parent does it)
            }
            // 2 children: copy the in-order successor (smallest in right subtree)
            Node* succ = n->right;
            while (succ->left != nullptr) succ = succ->left;
            n->key = succ->key;
            n->order = succ->order;
            // then delete the successor from the right subtree
            n->right = removeNode(n->right, succ->key);
        }
        return rebalance(n);
    }

    // ---------- validation ----------
    // Returns the height of the subtree, or -1 if something is wrong.
    // lo / hi are the allowed key range (nullptr = no limit).
    int check(Node* n, const Key* lo, const Key* hi) {
        if (n == nullptr) return 0;
        if (lo != nullptr && !(*lo < n->key)) return -1;   // BST order broken
        if (hi != nullptr && !(n->key < *hi)) return -1;
        int hl = check(n->left, lo, &n->key);
        if (hl == -1) return -1;
        int hr = check(n->right, &n->key, hi);
        if (hr == -1) return -1;
        int diff = hl - hr;
        if (diff > 1 || diff < -1) return -1;              // not balanced
        int realHeight = 1 + maxOf(hl, hr);
        if (n->height != realHeight) return -1;            // stored height is wrong
        return realHeight;
    }
};

#endif
