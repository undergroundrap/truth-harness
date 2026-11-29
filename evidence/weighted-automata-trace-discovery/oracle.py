import itertools
import json
import math
import sys
from fractions import Fraction


def main():
    case = json.load(sys.stdin)
    offset = Fraction(case["column_offset"])
    H = [[Fraction(j in (i, (i + 1) % 4)) + (offset if j == 0 else 0)
          for j in range(4)] for i in range(4)]

    def trace_quotient(permutation, weights):
        entries = [[*map(lambda j: H[i][j], permutation), 0, 0] for i in range(4)]
        entries += [[0, 0, 0, 0, 1, 0], [0, 0, 0, 0, 0, 1]]
        diag = [entries[i][i] for i in range(6)]
        if not all(diag):
            return None
        scaled = [[weights[i] * entries[i][j] / diag[i] for j in range(6)] for i in range(6)]
        energy = sum(scaled[i][j] * scaled[j][i] for i in range(6) for j in range(6))
        return sum(weights)**2 / energy

    uniforms = [q for p in itertools.permutations(range(4))
                if (q := trace_quotient(p, [Fraction(1)] * 6)) is not None]
    best_uniform = max(uniforms)
    weights = [Fraction(w) for w in case["weights"]]
    measured = trace_quotient(tuple(range(4)), weights)
    # The selected block has one coupled pair and four singleton coordinates.
    cross = offset / (1 + offset)
    block_weight = 1 / (1 + cross)
    assert weights == [block_weight] * 2 + [1] * 4
    assert measured == 4 + 2 * block_weight

    # The column shift preserves the alternating row relation and a 3-by-3 identity-triangular minor.
    assert all(sum((-1)**i * H[i][j] for i in range(4)) == 0 for j in range(4))
    assert H[1][1] * H[2][2] * H[3][3] == 1
    assert all(H[i][j] == 0 for i, j in [(2, 1), (3, 1), (3, 2)])
    print(json.dumps({"signed_minimum": 5, "nonnegative_minimum": math.ceil(measured),
                      "valid_uniform_matchings": len(uniforms), "best_uniform_bound": math.ceil(best_uniform),
                      "best_uniform_quotient": str(best_uniform),
                      "discovered_trace_quotient": str(measured), "first_two_weights": str(block_weight)}))


if __name__ == "__main__":
    main()
