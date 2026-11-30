#include "search-core.hpp"
#include <algorithm>
#include <limits>
#include <string>
#include <tuple>
#include <unordered_set>

struct Candidate {
    Network network;
    int score;
    std::string key;
};

std::string keyOf(const Network& net) {
    std::string key;
    key.reserve(net.size());
    for (auto pair : net) key.push_back(static_cast<char>(pair.low * wires + pair.high));
    return key;
}

int score(const FullBasis& basis, const Network& net, int cutoff, const Block& screen) {
    const int screened = std::popcount(run(screen, net));
    if (screened > cutoff) return screened;
    int bad = 0;
    for (const auto& block : basis) {
        bad += std::popcount(run(block, net));
        if (bad > cutoff) return bad;
    }
    return bad;
}

bool ahead(const Candidate& a, const Candidate& b) {
    return std::tie(a.score, a.key) < std::tie(b.score, b.key);
}

void keep(std::vector<Candidate>& top, Candidate candidate, std::size_t width) {
    auto position = std::lower_bound(top.begin(), top.end(), candidate, ahead);
    top.insert(position, std::move(candidate));
    if (top.size() > width) top.pop_back();
}

int main(int argc, char** argv) {
    if (argc != 2) throw std::runtime_error("Choose 1 or 8 retained schedules");
    const int width = std::stoi(argv[1]);
    if (width != 1 && width != 8) throw std::runtime_error("Unsupported beam width");
    Original original;
    for (auto& pair : original) {
        if (!(std::cin >> pair.low >> pair.high) || pair.low < 0 || pair.low >= pair.high || pair.high >= wires) {
            throw std::runtime_error("Invalid original comparator");
        }
    }
    Block screen{};
    std::array<bool, words> used{};
    for (int i = 0; i < blockWidth; ++i) {
        int word;
        if (!(std::cin >> word) || word < 0 || word >= words || used[word]) throw std::runtime_error("Invalid witness bank");
        used[word] = true;
        addWord(screen, i, word);
    }
    FullBasis basis{};
    for (int word = 0; word < words; ++word) addWord(basis[word / blockWidth], word % blockWidth, word);
    if (firstFailure(basis, original) >= 0) throw std::runtime_error("The known baseline failed");
    std::vector<Comparator> options;
    for (int i = 0; i < wires; ++i) for (int j = i + 1; j < wires; ++j) options.push_back({i, j});
    std::unordered_set<std::string> visited;
    std::vector<Candidate> beam;
    constexpr std::int64_t budget = 250000;
    std::int64_t evaluated = 0;
    int best = words + 1;
    Network bestNetwork;
    for (int deleted = 0; deleted < originalSize; ++deleted) {
        Network net;
        for (int k = 0; k < targetSize; ++k) net[k] = original[k + (k >= deleted)];
        auto key = keyOf(net);
        if (!visited.insert(key).second) continue;
        const int remaining = score(basis, net, words, screen);
        if (remaining < best) {
            best = remaining;
            bestNetwork = net;
        }
        keep(beam, {net, remaining, std::move(key)}, width);
    }
    std::cout << "{\"phase\":\"seeds\",\"bestFailures\":" << best << ",\"unique\":" << visited.size() << "}" << std::endl;
    for (int step = 1; !beam.empty() && best != 0 && evaluated < budget; ++step) {
        std::vector<Candidate> next;
        for (const auto& parent : beam) {
            if (best == 0 || evaluated == budget) break;
            Network candidate = parent.network;
            for (int index = 0; index < targetSize && best != 0 && evaluated < budget; ++index) {
                for (auto pair : options) {
                    if (pair == parent.network[index]) continue;
                    candidate[index] = pair;
                    auto key = keyOf(candidate);
                    if (!visited.insert(key).second) continue;
                    ++evaluated;
                    const int ceiling = next.size() < static_cast<std::size_t>(width) ? words : next.back().score;
                    const int bad = score(basis, candidate, ceiling, screen);
                    if (bad < best) {
                        best = bad;
                        bestNetwork = candidate;
                    }
                    if (bad <= ceiling) keep(next, {candidate, bad, std::move(key)}, width);
                    if (bad == 0 || evaluated == budget) break;
                }
                candidate[index] = parent.network[index];
            }
        }
        beam = std::move(next);
        std::cout << "{\"phase\":\"neighbors\",\"depth\":" << step << ",\"evaluated\":" << evaluated
            << ",\"bestFailures\":" << best << ",\"retained\":" << beam.size() << "}" << std::endl;
    }
    if (best == 0) {
        if (firstFailure(basis, bestNetwork) >= 0) throw std::runtime_error("Candidate did not pass independent full check");
        printNetwork(bestNetwork);
    } else {
        std::cout << "{\"status\":\"unresolved\",\"evaluated\":" << evaluated << ",\"bestFailures\":" << best << ",\"network\":[";
        for (std::size_t i = 0; i < bestNetwork.size(); ++i) {
            if (i != 0) std::cout << ',';
            std::cout << '[' << bestNetwork[i].low << ',' << bestNetwork[i].high << ']';
        }
        std::cout << "]}\n";
    }
}