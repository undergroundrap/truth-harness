#include "extended-core.hpp"


void printPair(int d, int e, BatchCounts c, bool complete) {
    std::cout << "{\"firstDeletion\":" << d << ",\"secondDeletion\":" << e
        << ",\"complete\":" << (complete ? "true" : "false") << ",\"evaluations\":" << c.fixed.evaluations
        << ",\"frozenScreened\":" << c.fixed.frozenScreened << ",\"previousScreened\":" << c.previousScreened
        << ",\"adaptiveScreened\":" << c.fixed.learnedScreened << ",\"exactChecks\":" << c.fixed.exactChecks
        << "}" << std::endl;
}

bool checkBase(const Network& net, const Block& frozen, const FullBasis& full,
        const WitnessBank& previous, WitnessBank& adaptive, BatchCounts& counts) {
    ++counts.fixed.evaluations;
    if (run(frozen, net)) ++counts.fixed.frozenScreened;
    else if (previous.refutes(net)) ++counts.previousScreened;
    else if (adaptive.refutes(net)) ++counts.fixed.learnedScreened;
    else {
        ++counts.fixed.exactChecks;
        int word = firstFailure(full, net);
        if (word < 0) return true;
        adaptive.learn(word);
    }
    return false;
}

int main() {
    constexpr int baselineLength = 52;
    std::array<Comparator, baselineLength> baseline;
    for (auto& c : baseline) {
        if (!(std::cin >> c.low >> c.high) || c.low < 0 || c.low >= c.high || c.high >= wires) {
            throw std::runtime_error("Invalid published comparator");
        }
    }
    Block frozen{};
    std::array<bool, words> alreadySeen{};
    auto readWord = [&]() {
        int code;
        if (!(std::cin >> code) || code < 0 || code >= words || alreadySeen[code]) throw std::runtime_error("Invalid frozen word");
        alreadySeen[code] = true;
        return code;
    };
    for (int i = 0; i < blockWidth; ++i) addWord(frozen, i, readWord());
    WitnessBank previous;
    for (int i = 0; i < 169; ++i) previous.learn(readWord());
    FullBasis full{};
    for (int code = 0; code < words; ++code) addWord(full[code / blockWidth], code % blockWidth, code);
    if (firstFailure(full, baseline) >= 0) throw std::runtime_error("The second published construction must sort");
    std::vector<Comparator> pairs;
    for (int i = 0; i < wires; ++i) for (int j = i + 1; j < wires; ++j) pairs.push_back({i, j});
    WitnessBank adaptive;
    for (int d = 0; d < baselineLength - 1; ++d) {
        for (int e = d + 1; e < baselineLength; ++e) {
            Network net;
            int index = 0;
            for (int i = 0; i < baselineLength; ++i) if (i != d && i != e) net[index++] = baseline[i];
            Network candidate = net;
            BatchCounts counts;
            if (checkBase(net, frozen, full, previous, adaptive, counts) ||
                explore<1>(0, frozen, net, candidate, pairs, full, previous, adaptive, counts) ||
                explore<2>(0, frozen, net, candidate, pairs, full, previous, adaptive, counts)) {
                printPair(d, e, counts, false);
                printNetwork(candidate);
                return 0;
            }
            printPair(d, e, counts, true);
        }
    }
    std::cout << "{\"status\":\"neighborhood-exhausted\",\"learned\":[";
    for (std::size_t i = 0; i < adaptive.words.size(); ++i) {
        if (i) std::cout << ',';
        std::cout << adaptive.words[i];
    }
    std::cout << "]}\n";
}
