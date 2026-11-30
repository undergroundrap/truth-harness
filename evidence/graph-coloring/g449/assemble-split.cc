#include <algorithm>
#include <array>
#include <charconv>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <numeric>
#include <stdexcept>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

using Integer = std::int64_t;
using Terms = std::vector<Integer>;

void require(bool condition, const char *message) {
  if (!condition) throw std::runtime_error(message);
}

void skipSpaces(std::string_view &row) {
  while (!row.empty() && (row.front() == ' ' || row.front() == '\t' || row.front() == '\r')) {
    row.remove_prefix(1);
  }
}

Integer number(std::string_view &row) {
  skipSpaces(row);
  Integer value;
  const char *end = row.data() + row.size();
  const auto result = std::from_chars(row.data(), end, value);
  require(result.ec == std::errc(), "Invalid LRAT integer");
  row.remove_prefix(result.ptr - row.data());
  require(row.empty() || row.front() == ' ' || row.front() == '\t' || row.front() == '\r',
          "Invalid token boundary");
  return value;
}

void sequence(std::string_view &row, Terms &values) {
  values.clear();
  for (Integer value = number(row); value != 0; value = number(row)) values.push_back(value);
}

class Output {
 public:
  explicit Output(Integer initial) : nextId(initial + 1) { buffer.reserve(1024 * 1024 + 32); }

  Integer clause(const Terms &literals, const Terms &hints) {
    const Integer id = nextId++;
    writeNumber(id);
    for (Integer lit : literals) writeNumber(lit);
    buffer += "0 ";
    for (Integer hint : hints) writeNumber(hint);
    buffer += "0\n";
    if (buffer.size() >= 1024 * 1024) flush();
    return id;
  }

  void remove(Terms &ids) {
    if (ids.empty()) return;
    std::sort(ids.begin(), ids.end());
    ids.erase(std::unique(ids.begin(), ids.end()), ids.end());
    writeNumber(nextId - 1);
    buffer += "d ";
    for (Integer id : ids) writeNumber(id);
    buffer += "0\n";
    if (buffer.size() >= 1024 * 1024) flush();
  }

  void flush() {
    std::cout.write(buffer.data(), buffer.size());
    require(std::cout.good(), "Cannot write assembled LRAT");
    buffer.clear();
  }

 private:
  void writeNumber(Integer value) {
    char data[32];
    const auto chars = std::to_chars(data, data + sizeof(data), value);
    require(chars.ec == std::errc(), "Cannot format LRAT integer");
    buffer.append(data, chars.ptr);
    buffer += ' ';
  }

  Integer nextId;
  std::string buffer;
};

Integer replayBranch(const std::string &path, Integer vars, const Terms &original,
                     const Terms &weaken, Output &out) {
  std::ifstream source(path);
  require(source.good(), "Cannot open branch trace");
  const Integer fixed = static_cast<Integer>(original.size()) - 1;
  std::unordered_map<Integer, Integer> learned;
  std::vector<std::int8_t> signs(vars + 1, 0);
  Terms literals, hints, outputLiterals, mappedHints, removed;
  std::string line;
  Integer final = 0, latest = fixed;
  while (std::getline(source, line)) {
    std::string_view row(line);
    skipSpaces(row);
    if (row.empty()) continue;
    const Integer id = number(row);
    skipSpaces(row);
    if (!row.empty() && row.front() == 'd') {
      row.remove_prefix(1);
      sequence(row, literals);
      if (final) continue;
      removed.clear();
      for (Integer local : literals) {
        if (local <= fixed) continue;
        auto entry = learned.find(local);
        if (entry == learned.end()) continue;
        if (entry->second) removed.push_back(entry->second);
        learned.erase(entry);
      }
      out.remove(removed);
      continue;
    }
    require(!final && id > latest, "Unexpected addition order");
    latest = id;
    sequence(row, literals);
    sequence(row, hints);
    skipSpaces(row);
    require(row.empty(), "Unexpected suffix after LRAT addition");
    outputLiterals.clear();
    bool tautology = false;
    const auto remember = [&](Integer lit) {
      require(lit != 0 && lit >= -vars && lit <= vars, "Out-of-range LRAT literal");
      auto &sign = signs[lit < 0 ? -lit : lit];
      const auto polarity = static_cast<std::int8_t>(lit > 0 ? 1 : -1);
      if (sign == 0) {
        outputLiterals.push_back(lit);
        sign = polarity;
      } else if (sign != polarity) {
        tautology = true;
      }
    };
    for (Integer lit : literals) remember(lit);
    for (Integer lit : weaken) remember(lit);
    for (Integer lit : outputLiterals) signs[lit < 0 ? -lit : lit] = 0;
    if (tautology) {
      learned.emplace(id, 0);
      continue;
    }
    mappedHints.clear();
    for (Integer hint : hints) {
      require(hint > 0 && hint < id, "Expected chronological RUP hint");
      if (hint <= fixed) {
        if (original[hint]) mappedHints.push_back(original[hint]);
      } else {
        const auto found = learned.find(hint);
        require(found != learned.end(), "Missing live LRAT hint");
        if (found->second) mappedHints.push_back(found->second);
      }
    }
    const Integer mapped = out.clause(outputLiterals, mappedHints);
    learned.emplace(id, mapped);
    if (literals.empty()) final = mapped;
  }
  require(source.eof() && final != 0, "Branch lacks terminal contradiction");
  removed.clear();
  for (const auto &[local, id] : learned) {
    if (id && id != final) removed.push_back(id);
  }
  out.remove(removed);
  return final;
}

void compose(const char *mapping, const std::string &directory) {
  std::ifstream plan(mapping);
  Integer variables, first, stages;
  require(static_cast<bool>(plan >> variables >> first >> stages) &&
          variables > 0 && variables <= 1000000 && first > 0 && first <= 1000000 &&
          stages > 0 && stages <= 7, "Invalid composition header");
  Output out(first);
  Terms closed;
  for (Integer stage = 1; stage <= stages; ++stage) {
    std::string name;
    Integer weakening, initial;
    require(static_cast<bool>(plan >> name >> weakening >> initial) &&
            weakening >= 0 && weakening <= variables && initial > 0 && initial <= 1000000,
            "Invalid composition stage");
    require(name == (stage == 7 ? "coverage" : "case" + std::to_string(stage)),
            "Unexpected composition order");
    Terms extra(weakening);
    for (auto &lit : extra) {
      require(static_cast<bool>(plan >> lit) && lit != 0 && lit >= -variables && lit <= variables,
              "Invalid cube weakening");
    }
    Terms mapping(initial + 1, 0);
    for (Integer i = 1; i <= initial; ++i) {
      Integer index;
      require(static_cast<bool>(plan >> index) && index <= first &&
              index >= -static_cast<Integer>(closed.size()), "Unknown mapped clause ID");
      mapping[i] = index < 0 ? closed[-index - 1] : index;
    }
    const auto final = replayBranch(directory + "/" + name + ".lrat", variables, mapping, extra, out);
    closed.push_back(final);
    std::cerr << name << " derived clause " << final << '\n';
  }
  std::string trailing;
  require(!(plan >> trailing), "Unexpected composition suffix");
  out.flush();
}

int main(int argc, char **argv) {
  try {
    std::ios::sync_with_stdio(false);
    if (argc == 4 && std::string_view(argv[1]) == "--compose") {
      compose(argv[2], argv[3]);
      return 0;
    }
    require(argc == 7, "Usage: assemble-split DIRECTORY VARIABLES CLAUSES ROOT POSITIVE NEGATIVE");
    auto parsePositive = [](std::string_view row) {
      const Integer value = number(row);
      require(row.empty() && value > 0 && value <= 1000000, "Invalid positive parameter");
      return value;
    };
    const Integer vars = parsePositive(argv[2]), count = parsePositive(argv[3]);
    const Integer first = parsePositive(argv[4]);
    const std::array<Integer, 2> next{parsePositive(argv[5]), parsePositive(argv[6])};
    require(first <= vars, "Invalid root split");
    Output out(count);
    Terms parent;
    Terms original(count + 3);
    std::iota(original.begin(), original.begin() + count + 1, 0);
    for (int branch = 0; branch < 2; ++branch) {
      const Integer sign = branch == 0 ? first : -first;
      const Integer pivot = next[branch];
      require(pivot <= vars && pivot != first, "Invalid child split");
      const std::string path = std::string(argv[1]) + "/split" + std::to_string(branch);
      const Integer left = replayBranch(path + "0.lrat", vars, original, {-sign, -pivot}, out);
      const Integer right = replayBranch(path + "1.lrat", vars, original, {-sign, pivot}, out);
      Terms children{left, right};
      parent.push_back(out.clause({-sign}, children));
      out.remove(children);
    }
    out.clause({}, parent);
    out.flush();
    return 0;
  } catch (const std::exception &error) {
    std::cerr << error.what() << '\n';
    return 1;
  }
}
