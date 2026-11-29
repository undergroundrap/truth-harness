from fractions import Fraction
import json
import sys


def determinant(matrix):
    rows = [list(map(Fraction, row)) for row in matrix]
    det = Fraction(1)
    for column in range(len(rows)):
        pivot = next((i for i in range(column, len(rows)) if rows[i][column]), None)
        if pivot is None:
            return Fraction(0)
        if pivot != column:
            rows[pivot], rows[column] = rows[column], rows[pivot]
            det = -det
        diagonal = rows[column][column]
        det *= diagonal
        for i in range(column + 1, len(rows)):
            factor = rows[i][column] / diagonal
            rows[i] = [a - factor * b for a, b in zip(rows[i], rows[column])]
    return det


def audit(case):
    m = case["half_period"]
    rotations = dict(zip(case["alphabet"], case["rotations"]))
    weights = dict(zip(case["alphabet"], map(Fraction, case["row_weights"])))

    def effect(word):
        turn, scale = 0, Fraction(1)
        for letter in word:
            turn += rotations[letter]
            scale *= weights[letter]
        return turn, scale

    def value(word):
        turn, scale = effect(word)
        residue = turn % (2 * m)
        return scale * (1 + int(residue == 0) - int(residue == m))

    first = case["alphabet"][0]
    hankel = [[value([first] * (i + j)) for j in range(m + 1)] for i in range(m + 1)]
    minor = determinant(hankel)
    assert minor != 0
    # The constant coordinate plus the signed action on the m opposite pairs.
    turn, scale = effect(case["shift"])
    signed_diagonal = (-1) ** (turn // m) * m if turn % m == 0 else 0
    trace = scale * (1 + signed_diagonal)
    result = {"nonsingular_minor_determinant": str(minor), "signed_rank": m + 1, "trace": str(trace),
              "unit_bound_applies": all(weight <= 1 for weight in weights.values())}
    if result["unit_bound_applies"]:
        result["minimum_from_trace"] = m + 1 - trace.__floor__()
    else:
        letter = next(letter for letter, weight in weights.items() if weight > 1)
        result["amplifying_coefficients"] = [str(value([letter] * (2 * m * k))) for k in range(3)]
    return result


if __name__ == "__main__":
    print(json.dumps([audit(case) for case in json.load(sys.stdin)]))
