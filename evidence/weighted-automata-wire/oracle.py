import json
import sys
from fractions import Fraction


def multiply(vector, matrix):
    return [sum(x * Fraction(entry) for x, entry in zip(vector, column))
            for column in zip(*matrix)]


def dot(row, output):
    return sum(x * Fraction(y) for x, y in zip(row, output))


def main():
    case = json.load(sys.stdin)
    model, word = case["model"], case["word"]
    alphabet = model["alphabet"]
    cost = [int(entry) for entry in model["letter_costs"]]
    left, right = model["left"], model["right"]
    states = [[Fraction(x) for x in entry["initial"]] for entry in (left, right)]
    total = 0
    for letter in word:
        symbol = alphabet.index(letter)
        states = [multiply(row, entry["transitions"][symbol]) for row, entry in zip(states, (left, right))]
        total += cost[symbol]
    a, b = [dot(row, entry["final"]) for row, entry in zip(states, (left, right))]
    assert a != b and all(entry >= 0 for entry in cost)
    domain = "nonnegative-cost"
    if total:
        # Every cheaper word uses only x. Its left state is initial + k times direction.
        assert [letter for letter, price in zip(alphabet, cost) if price < total] == ["x"]
        start = [Fraction(x) for x in left["initial"]]
        direction = [Fraction(0), Fraction(0), Fraction(1)]
        matrix = left["transitions"][alphabet.index("x")]
        assert multiply(start, matrix) == [a + b for a, b in zip(start, direction)]
        assert multiply(direction, matrix) == direction
        assert dot(start, left["final"]) == dot(direction, left["final"]) == 0
        assert all(Fraction(value) == 0 for value in right["final"])
        domain = "all-free-prefix-lengths"
    print(json.dumps({"minimum_cost": str(total), "left_value": str(a), "right_value": str(b),
                      "lower_oracle": domain}))


if __name__ == "__main__":
    main()
