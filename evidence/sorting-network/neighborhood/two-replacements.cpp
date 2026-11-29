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

void printSlice(int deletion, Counts c) {
    std::cout << "{\"deletion\":" << deletion << ",\"evaluations\":" << c.evaluations
        << ",\"frozenScreened\":" << c.frozenScreened << ",\"learnedScreened\":" << c.learnedScreened
        << ",\"exactChecks\":" << c.exactChecks << "}" << std::endl;
}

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

int main() {
    Original baseline;
    for (auto& c : baseline) {
        if (!(std::cin >> c.low >> c.high) || c.low < 0 || c.low >= c.high || c.high >= wires) {
            throw std::runtime_error("Invalid published comparator");
        }
    }
    Block frozen{};
    std::array<bool, words> alreadySeen{};
    for (int i = 0; i < blockWidth; ++i) {
        int code;
        if (!(std::cin >> code) || code < 0 || code >= words || alreadySeen[code]) {
            throw std::runtime_error("Invalid frozen counterexample");
        }
        alreadySeen[code] = true;
        addWord(frozen, i, code);
    }
    FullBasis full{};
    for (int code = 0; code < words; ++code) addWord(full[code / blockWidth], code % blockWidth, code);
    if (firstFailure(full, baseline) >= 0) throw std::runtime_error("The baseline must sort");

    std::vector<Comparator> pairs;
    for (int i = 0; i < wires; ++i) for (int j = i + 1; j < wires; ++j) pairs.push_back({i, j});
    WitnessBank learned;
    for (int d = 0; d < originalSize; ++d) {
        Network net;
        for (int k = 0; k < targetSize; ++k) net[k] = baseline[k + (k >= d)];
        Network candidate = net;
        std::array<Block, targetSize> stateBefore;
        stateBefore[0] = frozen;
        for (int k = 1; k < targetSize; ++k) {
            stateBefore[k] = stateBefore[k - 1];
            compare(stateBefore[k], net[k - 1]);
        }
        Counts counts;
        for (int i = 0; i < targetSize - 1; ++i) {
            for (auto a : pairs) {
                if (a == net[i]) continue;
                candidate[i] = a;
                Block before = stateBefore[i];
                compare(before, a);
                for (int j = i + 1; j < targetSize; ++j) {
                    for (auto b : pairs) {
                        if (b == net[j]) continue;
                        ++counts.evaluations;
                        candidate[j] = b;
#if defined(TH_DIRECT_SCREEN)
                        auto frozenFailures = run(frozen, candidate);
#else
                        Block output = before;
                        compare(output, b);
                        for (int k = j + 1; k < targetSize; ++k) compare(output, net[k]);
                        auto frozenFailures = failures(output);
#endif
                        if (frozenFailures) {
                            ++counts.frozenScreened;
                            continue;
                        }
                        if (learned.refutes(candidate)) {
                            ++counts.learnedScreened;
                            continue;
                        }
                        ++counts.exactChecks;
                        int word = firstFailure(full, candidate);
                        if (word < 0) {
                            printSlice(d, counts);
                            printNetwork(candidate);
                            return 0;
                        }
                        learned.learn(word);
                    }
                    candidate[j] = net[j];
                    compare(before, net[j]);
                }
            }
            candidate[i] = net[i];
        }
        printSlice(d, counts);
    }
    std::cout << "{\"status\":\"neighborhood-exhausted\",\"learned\":[";
    for (std::size_t i = 0; i < learned.words.size(); ++i) {
        if (i) std::cout << ',';
        std::cout << learned.words[i];
    }
    std::cout << "]}\n";
}
