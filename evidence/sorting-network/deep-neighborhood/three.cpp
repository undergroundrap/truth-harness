#include "extended-core.hpp"
#include <string_view>

int main(int argc, char** argv) {
    if (argc != 2) throw std::runtime_error("Choose tail or deletion33");
    const std::string_view scope = argv[1];
    if (scope != "tail" && scope != "deletion33") throw std::runtime_error("Unknown deletion scope");
    const int firstDeletion = scope == "tail" ? 50 : 33;
    const int lastDeletion = scope == "tail" ? 43 : 33;
    Original baseline;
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
    if (firstFailure(full, baseline) >= 0) throw std::runtime_error("The baseline must sort");
    std::vector<Comparator> pairs;
    for (int i = 0; i < wires; ++i) for (int j = i + 1; j < wires; ++j) pairs.push_back({i, j});
    WitnessBank adaptive;
    for (int d = firstDeletion; d >= lastDeletion; --d) {
        Network net;
        for (int k = 0; k < targetSize; ++k) net[k] = baseline[k + (k >= d)];
        Network candidate = net;
        BatchCounts counts;
        Block before = frozen;
        for (int i = 0; i <= targetSize - 3; ++i) {
            for (auto c : pairs) {
                if (c == net[i]) continue;
                Block state = before;
                compare(state, c);
                candidate[i] = c;
                if (explore<2>(i + 1, state, net, candidate, pairs, full, previous, adaptive, counts)) {
                    printProgress(d, i, counts, false);
                    printNetwork(candidate);
                    return 0;
                }
            }
            candidate[i] = net[i];
            compare(before, net[i]);
            printProgress(d, i, counts, true);
        }
    }
    std::cout << "{\"status\":\"neighborhood-exhausted\",\"learned\":[";
    for (std::size_t i = 0; i < adaptive.words.size(); ++i) {
        if (i) std::cout << ',';
        std::cout << adaptive.words[i];
    }
    std::cout << "]}\n";
}
