#include "cadical.hpp"

#include <algorithm>
#include <chrono>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>

using Clock = std::chrono::steady_clock;
using Milliseconds = std::chrono::milliseconds;

class Deadline final : public CaDiCaL::Terminator {
 public:
  explicit Deadline(Clock::time_point stop) : stop_(stop) {}

  bool terminate() override { return Clock::now() >= stop_; }

 private:
  Clock::time_point stop_;
};

int fail(const char* message) {
  std::cerr << message << '\n';
  return 2;
}

int main(int argc, char** argv) {
  if (argc != 3 && argc != 4) return fail("Expected guarded DIMACS, an assumption schedule and optional phases");
  std::ifstream cnf(argv[1]);
  std::ifstream schedule(argv[2]);
  std::string p, kind;
  int variables, clauses;
  if (!(cnf >> p >> kind >> variables >> clauses) || p != "p" || kind != "cnf" ||
      variables < 1 || clauses < 1) {
    return fail("Invalid guarded CNF header");
  }
  int cases, assumptions, witness_variables;
  if (!(schedule >> p >> kind >> cases >> assumptions >> witness_variables) ||
      p != "p" || kind != "cases" || cases < 1 || assumptions < 0 ||
      witness_variables < 4 || witness_variables > variables || witness_variables % 4) {
    return fail("Invalid assumption schedule header");
  }
  CaDiCaL::Solver solver;
  if (!solver.configure("sat") || !solver.set("quiet", 1) || !solver.set("forcephase", 1) ||
      !solver.set("scorefactor", 950)) {
    return fail("The pinned solver rejected the search configuration");
  }
  for (int row = 0; row < clauses; ++row) {
    int literal;
    do {
      if (!(cnf >> literal) || literal < -variables || literal > variables) {
        return fail("Invalid guarded clause");
      }
      solver.add(literal);
    } while (literal != 0);
  }
  if (cnf >> p) return fail("Unexpected guarded CNF data");

  if (argc == 4) {
    std::ifstream phases(argv[3]);
    if (!phases) return fail("Unable to read decision phases");
    std::vector<bool> seen(witness_variables + 1);
    int literal;
    while (phases >> std::ws && !phases.eof()) {
      if (!(phases >> literal) || !literal || literal < -witness_variables || literal > witness_variables ||
          seen[std::abs(literal)]) {
        return fail("Invalid decision phase");
      }
      seen[std::abs(literal)] = true;
      solver.phase(literal);
    }
    if (!phases.eof()) return fail("Invalid decision phase input");
  }

  long long elapsed = 0;
  const long long budget = 3600000;
  for (int index = 0; index < cases && elapsed < budget; ++index) {
    int recorded_index;
    if (!(schedule >> recorded_index) || recorded_index != index) {
      return fail("Unexpected assumption schedule index");
    }
    for (int item = 0; item < assumptions; ++item) {
      int literal;
      if (!(schedule >> literal) || literal < -variables || literal > variables ||
          std::abs(literal) <= witness_variables) {
        return fail("Invalid guard assumption");
      }
      solver.assume(literal);
    }
    const auto limit = std::min(30000LL, budget - elapsed);
    const auto start = Clock::now();
    Deadline terminator(start + Milliseconds(limit));
    solver.connect_terminator(&terminator);
    const int status = solver.solve();
    solver.disconnect_terminator();
    const auto milliseconds = std::chrono::ceil<Milliseconds>(Clock::now() - start).count();
    elapsed += milliseconds;

    std::string witness;
    if (status == 10) {
      for (int group = 0; group < witness_variables; group += 4) {
        int selected = -1;
        for (int c = 0; c < 4; ++c) {
          const int literal = group + c + 1;
          if (solver.val(literal) != literal) continue;
          if (selected != -1) return fail("Several colors are active at a vertex");
          selected = c;
        }
        if (selected == -1) return fail("Missing color in solver model");
        witness.push_back(static_cast<char>('0' + selected));
      }
    } else if (status != 0 && status != 20) {
      return fail("Unexpected solver status");
    }
    std::cout << "{\"index\":" << index << ",\"solverStatus\":" << status
              << ",\"limitMilliseconds\":" << limit << ",\"milliseconds\":" << milliseconds;
    if (status == 10) std::cout << ",\"witness\":\"" << witness << "\"";
    std::cout << "}" << std::endl;
  }
  return 0;
}
