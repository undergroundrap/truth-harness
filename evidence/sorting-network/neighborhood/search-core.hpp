#pragma once

#include <array>
#include <bit>
#include <cstdint>
#include <iostream>
#include <stdexcept>
#include <vector>

constexpr int wires = 14;
constexpr int originalSize = 51;
constexpr int targetSize = originalSize - 1;
constexpr int words = 1 << wires;
constexpr int blockWidth = 64;
constexpr int adaptiveLimit = 192;

struct Comparator {
    int low;
    int high;
    bool operator==(const Comparator&) const = default;
};

using Block = std::array<std::uint64_t, wires>;
using Network = std::array<Comparator, targetSize>;
using Original = std::array<Comparator, originalSize>;
using FullBasis = std::array<Block, words / blockWidth>;

void addWord(Block& board, int bitColumn, int code) {
    for (int i = 0; i < wires; ++i) {
        if (code & (1 << i)) board[i] |= std::uint64_t{1} << bitColumn;
    }
}

void compare(Block& board, Comparator cmp) {
    auto lo = board[cmp.low];
    auto hi = board[cmp.high];
    board[cmp.low] = lo & hi;
    board[cmp.high] = lo | hi;
}

std::uint64_t failures(const Block& board) {
    std::uint64_t mask = 0;
    for (int i = 1; i < wires; ++i) mask |= board[i - 1] & ~board[i];
    return mask;
}

template<std::size_t size>
std::uint64_t run(Block board, const std::array<Comparator, size>& net) {
    for (auto c : net) compare(board, c);
    return failures(board);
}

template<std::size_t size>
int firstFailure(const FullBasis& basis, const std::array<Comparator, size>& net) {
    for (int b = 0; b < words / blockWidth; ++b) {
        auto mask = run(basis[b], net);
        if (mask) return b * blockWidth + std::countr_zero(mask);
    }
    return -1;
}

struct Counts {
    std::int64_t evaluations = 0;
    std::int64_t frozenScreened = 0;
    std::int64_t learnedScreened = 0;
    std::int64_t exactChecks = 0;
};

class WitnessBank {
    std::array<Block, adaptiveLimit / blockWidth> blocks{};
public:
    std::vector<int> words;

    bool refutes(const Network& net) const {
        for (std::size_t i = 0; i * blockWidth < words.size(); ++i) {
            if (run(blocks[i], net)) return true;
        }
        return false;
    }

    void learn(int code) {
        if (words.size() == adaptiveLimit) return;
        addWord(blocks[words.size() / blockWidth], words.size() % blockWidth, code);
        words.push_back(code);
    }
};

void printNetwork(const Network& net) {
    std::cout << "{\"status\":\"candidate\",\"network\":[";
    bool comma = false;
    for (auto c : net) {
        if (comma) std::cout << ',';
        std::cout << '[' << c.low << ',' << c.high << ']';
        comma = true;
    }
    std::cout << "]}\n";
}
