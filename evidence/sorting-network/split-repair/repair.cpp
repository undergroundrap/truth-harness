#include "search-core.hpp"

#include <algorithm>
#include <numeric>
#include <string>
#include <utility>

#ifndef TRUTH_SORT_SAMPLE_WORDS
#define TRUTH_SORT_SAMPLE_WORDS 12
#endif
constexpr int sampleSize = TRUTH_SORT_SAMPLE_WORDS;
static_assert(sampleSize > 0 && sampleSize <= blockWidth);
using Sample = std::array<int, sampleSize>;

struct Split {
    int first;
    int join;
};

constexpr Split controlSplit{18, 34};

struct Edit {
    int first;
    int second;
    Comparator a;
    Comparator b;
};

void applyEdit(Network& candidate, const Edit& edit) {
    candidate[edit.first] = edit.a;
    candidate[edit.second] = edit.b;
}

Block runHalf(Block board, const Network& base, const Edit& edit, int begin, int end) {
    for (int i = begin; i < edit.first; ++i) compare(board, base[i]);
    compare(board, edit.a);
    for (int i = edit.first + 1; i < edit.second; ++i) compare(board, base[i]);
    compare(board, edit.b);
    for (int i = edit.second + 1; i < end; ++i) compare(board, base[i]);
    return board;
}

std::vector<Edit> allEdits(const Network& base, const std::vector<int>& positions,
        const std::vector<Comparator>& replacements) {
    std::vector<Edit> edits;
    for (int i : positions) for (int j : positions) {
        if (i >= j) continue;
        for (auto a : replacements) if (a != base[i]) {
            for (auto b : replacements) if (b != base[j]) edits.push_back({i, j, a, b});
        }
    }
    return edits;
}

int getWord(const Block& board, int column) {
    int result = 0;
    for (int wire = 0; wire < wires; ++wire) result |= ((board[wire] >> column) & 1) << wire;
    return result;
}

Block pack(const Sample& inputs) {
    Block board{};
    for (std::size_t i = 0; i < inputs.size(); ++i) addWord(board, i, inputs[i]);
    return board;
}

struct LeftRecord {
    std::array<std::uint16_t, sampleSize> outputs;
    int edit;
};

class LeftTrie {
    struct Node {
        int first;
        int last;
        int firstEdge;
        int lastEdge;
    };
    struct Edge {
        int word;
        int child;
    };
    std::vector<LeftRecord> records;
    std::vector<Node> nodes;
    std::vector<Edge> edges;

    int insert(int first, int last, int depth) {
        int node = static_cast<int>(nodes.size());
        nodes.push_back({first, last, 0, 0});
        if (depth == sampleSize) return node;
        int edgeBegin = static_cast<int>(edges.size());
        int i = first;
        while (i < last) {
            int word = records[i].outputs[depth];
            edges.push_back({word, i});
            do { ++i; } while (i < last && records[i].outputs[depth] == word);
        }
        int edgeEnd = static_cast<int>(edges.size());
        nodes[node].firstEdge = edgeBegin;
        nodes[node].lastEdge = edgeEnd;
        for (int e = edgeBegin; e < edgeEnd; ++e) {
            int next = e + 1 < edgeEnd ? edges[e + 1].child : last;
            int child = insert(edges[e].child, next, depth + 1);
            edges[e].child = child;
        }
        return node;
    }

    template<typename Visit>
    bool query(int id, const std::array<bool, words>& accepts, std::uint64_t& visited, Visit& visit) const {
        const auto& node = nodes[id];
        ++visited;
        if (node.firstEdge == node.lastEdge) {
            for (int i = node.first; i < node.last; ++i) {
                if (visit(records[i].edit)) return true;
            }
            return false;
        }
        for (int i = node.firstEdge; i < node.lastEdge; ++i) {
            const auto& edge = edges[i];
            if (accepts[edge.word] && query(edge.child, accepts, visited, visit)) return true;
        }
        return false;
    }

public:
    std::vector<int> middleWords;

    LeftTrie(const Network& base, Split split, const std::vector<Edit>& left, const Sample& sample) {
        if (left.empty()) throw std::runtime_error("empty left scope");
        Block initial = pack(sample);
        for (int i = 0; i < split.first; ++i) compare(initial, base[i]);
        std::array<bool, words> used{};
        records.reserve(left.size());
        for (std::size_t i = 0; i < left.size(); ++i) {
            auto outputs = runHalf(initial, base, left[i], split.first, split.join);
            LeftRecord item{{}, static_cast<int>(i)};
            for (int j = 0; j < sampleSize; ++j) {
                int word = getWord(outputs, j);
                item.outputs[j] = word;
                used[word] = true;
            }
            records.push_back(item);
        }
        for (int word = 0; word < words; ++word) if (used[word]) middleWords.push_back(word);
        std::sort(records.begin(), records.end(), [](const auto& a, const auto& b) {
            if (a.outputs == b.outputs) return a.edit < b.edit;
            return a.outputs < b.outputs;
        });
        insert(0, static_cast<int>(records.size()), 0);
    }

    template<typename Visit>
    bool matches(const std::array<bool, words>& accepts, std::uint64_t& visited, Visit& visit) const {
        return query(0, accepts, visited, visit);
    }
};

class SuffixScreen {
    const Network& base;
    int join;
    LeftTrie trie;
    std::vector<Block> blocks;
    std::array<bool, words> accepts{};

public:
    std::uint64_t visited = 0;
    SuffixScreen(const Network& network, Split split, const std::vector<Edit>& left, const Sample& sample)
        : base(network), join(split.join), trie(base, split, left, sample),
          blocks((trie.middleWords.size() + blockWidth - 1) / blockWidth) {
        for (std::size_t i = 0; i < trie.middleWords.size(); ++i) {
            addWord(blocks[i / blockWidth], i % blockWidth, trie.middleWords[i]);
        }
    }

    std::size_t distinctMiddleWords() const { return trie.middleWords.size(); }

    template<typename Visit>
    bool compatible(const Edit& right, Visit& visit) {
        for (std::size_t b = 0; b < blocks.size(); ++b) {
            auto mask = failures(runHalf(blocks[b], base, right, join, targetSize));
            std::size_t end = std::min((b + 1) * blockWidth, trie.middleWords.size());
            for (std::size_t i = b * blockWidth; i < end; ++i) {
                accepts[trie.middleWords[i]] = ((mask >> (i % blockWidth)) & 1) == 0;
            }
        }
        return trie.matches(accepts, visited, visit);
    }
};

void compareWithDirect(const Network& base, const Sample& sample, const std::string& label) {
    const std::vector<Comparator> alternatives{{0,1},{1,2},{2,3},{3,4},{4,5},{5,10},{6,11},{0,13}};
    const auto left = allEdits(base, {24,31}, alternatives);
    const auto right = allEdits(base, {35,42}, alternatives);
    SuffixScreen factored(base, controlSplit, left, sample);
    const Block input = pack(sample);
    std::uint64_t matches = 0;
    for (const auto& repair : right) {
        std::vector<bool> found(left.size());
        auto note = [&](int index) {
            if (found[index]) throw std::runtime_error("duplicate match");
            found[index] = true;
            return false;
        };
        factored.compatible(repair, note);
        for (std::size_t j = 0; j < left.size(); ++j) {
            auto candidate = base;
            applyEdit(candidate, repair);
            applyEdit(candidate, left[j]);
            bool direct = run(input, candidate) == 0;
            if (direct != found[j]) throw std::runtime_error("factored screen disagrees with direct run");
            matches += direct;
        }
    }
    std::cout << "{\"control\":\"" << label << "\",\"schedules\":" << left.size() * right.size()
        << ",\"matched\":" << matches << "}" << std::endl;
}

int main(int argc, char** argv) {
    Split split = controlSplit;
    if (argc == 3) {
        std::size_t firstEnd = 0, joinEnd = 0;
        split = {std::stoi(argv[1], &firstEnd), std::stoi(argv[2], &joinEnd)};
        if (firstEnd != std::string(argv[1]).size() || joinEnd != std::string(argv[2]).size() ||
            split.first < 0 || split.first > targetSize - 4 || split.join > targetSize - 2 ||
            split.join < split.first + 2)
            throw std::runtime_error("invalid split");
    } else if (argc != 1) {
        throw std::runtime_error("provide both the first edit position and the join");
    }
    Original original{};
    for (auto& c : original) {
        if (!(std::cin >> c.low >> c.high) || c.low < 0 || c.high >= wires || c.low >= c.high)
            throw std::runtime_error("invalid baseline");
    }
    Network base{};
    std::copy(original.begin(), original.begin() + 33, base.begin());
    std::copy(original.begin() + 34, original.end(), base.begin() + 33);
    Sample sample{};
    for (int& word : sample) {
        if (!(std::cin >> word) || word < 0 || word >= words) throw std::runtime_error("invalid sample");
    }
    compareWithDirect(base, sample, "frozen witnesses");
    Sample sorted{};
    for (int i = 0; i < sampleSize; ++i) sorted[i] = (words - 1) ^ ((1 << (i % (wires + 1))) - 1);
    compareWithDirect(base, sorted, "sorted positive control");

    WitnessBank earlier;
    WitnessBank previousSearch;
    int word = 0;
    int priorCount = 0;
    while (std::cin >> word) {
        if (word < 0 || word >= words) throw std::runtime_error("invalid prior witness");
        if (priorCount < 64) earlier.learn(word);
        else previousSearch.learn(word);
        ++priorCount;
    }
    if (priorCount != 233 || !std::cin.eof()) throw std::runtime_error("missing or invalid witness bank");
    FullBasis full{};
    for (int i = 0; i < words; ++i) addWord(full[i / blockWidth], i % blockWidth, i);
    WitnessBank adaptive;
    std::vector<Comparator> pairs;
    for (int i = 0; i < wires; ++i) for (int j = i + 1; j < wires; ++j) pairs.push_back({i, j});
    std::vector<int> leftPositions(split.join - split.first);
    std::vector<int> rightPositions(targetSize - split.join);
    std::iota(leftPositions.begin(), leftPositions.end(), split.first);
    std::iota(rightPositions.begin(), rightPositions.end(), split.join);
    const auto left = allEdits(base, leftPositions, pairs);
    const auto right = allEdits(base, rightPositions, pairs);
    SuffixScreen meet(base, split, left, sample);
    std::uint64_t matches = 0, previous = 0, learned = 0, exact = 0;
    for (std::size_t i = 0; i < right.size(); ++i) {
        if (i > 0 && i % 100000 == 0) {
            std::cout << "{\"rightChecked\":" << i << ",\"sampleMatches\":" << matches
                << ",\"trieVisits\":" << meet.visited << "}" << std::endl;
        }
        auto rightFixed = base;
        applyEdit(rightFixed, right[i]);
        auto check = [&](int leftIndex) {
            ++matches;
            auto candidate = rightFixed;
            applyEdit(candidate, left[leftIndex]);
            if (earlier.refutes(candidate) || previousSearch.refutes(candidate)) { ++previous; return false; }
            if (adaptive.refutes(candidate)) { ++learned; return false; }
            ++exact;
            int witness = firstFailure(full, candidate);
            if (witness != -1) { adaptive.learn(witness); return false; }
            printNetwork(candidate);
            return true;
        };
        if (meet.compatible(right[i], check)) return 0;
    }
    std::cout << "{\"status\":\"neighborhood-exhausted\",\"left\":" << left.size() << ",\"right\":" << right.size()
        << ",\"scheduledPairs\":" << std::uint64_t{left.size()} * right.size()
        << ",\"middleWords\":" << meet.distinctMiddleWords() << ",\"trieVisits\":" << meet.visited
        << ",\"sampleMatches\":" << matches << ",\"earlierScreened\":" << previous
        << ",\"adaptiveScreened\":" << learned << ",\"exactChecks\":" << exact << ",\"learned\":[";
    for (std::size_t i = 0; i < adaptive.words.size(); ++i) std::cout << (i ? "," : "") << adaptive.words[i];
    std::cout << "]}" << std::endl;
}
