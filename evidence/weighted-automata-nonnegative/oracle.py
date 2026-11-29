import json
import sys
from fractions import Fraction
from itertools import combinations


def determinant(rows):
    if not rows:
        return Fraction(1)
    return sum((-1) ** i * entry * determinant([row[:i] + row[i+1:] for row in rows[1:]])
               for i, entry in enumerate(rows[0]))


def main():
    packet = json.load(sys.stdin)
    m = packet["half_period"]
    low = Fraction(packet["low"])
    period = 2 * m
    assert 0 <= low < 1
    values = [low] * m + [Fraction(1)] * m

    def observe(index):
        return values[index % period]

    signed_minor = [[observe(i + j) for j in range(m + 1)] for i in range(m + 1)]
    signed_determinant = determinant(signed_minor)
    assert abs(signed_determinant) == (1 + low) * (1 - low) ** m

    prefix, suffix = packet["prefix_lengths"], packet["suffix_lengths"]
    assert len(prefix) == len(suffix) == period
    matrix = [[observe(i + j) for j in suffix] for i in prefix]
    assert all(matrix[i][i] == 1 for i in range(period))
    ratios = [matrix[i][j] * matrix[j][i] for i, j in combinations(range(period), 2)]
    largest = max(ratios)
    assert largest == low
    assert largest < Fraction(1, (period - 1) ** 2)
    print(json.dumps({"signed_minor_determinant": str(signed_determinant),
                      "positive_lower_bound": period,
                      "zero_entries": sum(entry == 0 for row in matrix for entry in row),
                      "largest_cross_product": str(largest),
                      "antiperiodic_recurrence_order": m + 1}))


if __name__ == "__main__":
    main()
