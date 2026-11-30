#include "search-core.hpp"

void printSlice(int deletion, Counts c) {
    std::cout << "{\"deletion\":" << deletion << ",\"evaluations\":" << c.evaluations
        << ",\"frozenScreened\":" << c.frozenScreened << ",\"learnedScreened\":" << c.learnedScreened
        << ",\"exactChecks\":" << c.exactChecks << "}" << std::endl;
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
