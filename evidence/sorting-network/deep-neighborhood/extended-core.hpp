#pragma once

#include "search-core.hpp"

struct BatchCounts {
    Counts fixed;
    std::int64_t previousScreened = 0;
};

template<int edits>
bool explore(int start, Block before, const Network& net, Network& candidate,
        const std::vector<Comparator>& pairs, const FullBasis& full,
        const WitnessBank& previous, WitnessBank& adaptive, BatchCounts& counts) {
    for (int i = start; i <= targetSize - edits; ++i) {
        for (auto a : pairs) {
            if (a == net[i]) continue;
            Block output = before;
            compare(output, a);
            candidate[i] = a;
            if constexpr (edits > 1) {
                if (explore<edits - 1>(i + 1, output, net, candidate, pairs, full, previous, adaptive, counts)) return true;
            } else {
                ++counts.fixed.evaluations;
                for (int k = i + 1; k < targetSize; ++k) compare(output, net[k]);
                if (failures(output)) {
                    ++counts.fixed.frozenScreened;
                } else if (previous.refutes(candidate)) {
                    ++counts.previousScreened;
                } else if (adaptive.refutes(candidate)) {
                    ++counts.fixed.learnedScreened;
                } else {
                    ++counts.fixed.exactChecks;
                    int word = firstFailure(full, candidate);
                    if (word < 0) return true;
                    adaptive.learn(word);
                }
            }
        }
        candidate[i] = net[i];
        compare(before, net[i]);
    }
    return false;
}

void printProgress(int deletion, int fixedFirst, BatchCounts c, bool complete) {
    std::cout << "{\"deletion\":" << deletion << ",\"first\":" << fixedFirst
        << ",\"complete\":" << (complete ? "true" : "false") << ",\"evaluations\":" << c.fixed.evaluations
        << ",\"frozenScreened\":" << c.fixed.frozenScreened << ",\"previousScreened\":" << c.previousScreened
        << ",\"adaptiveScreened\":" << c.fixed.learnedScreened << ",\"exactChecks\":" << c.fixed.exactChecks
        << "}" << std::endl;
}
