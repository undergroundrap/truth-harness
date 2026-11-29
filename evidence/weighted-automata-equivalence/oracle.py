"""Independent state-walk oracle for the frozen small automata."""
import itertools
import json
import sys
from fractions import Fraction


def weight(model, word):
    initial = [Fraction(value) for value in model["initial"]]
    final = [Fraction(value) for value in model["final"]]
    transitions = [
        [[Fraction(value) for value in row] for row in matrix]
        for matrix in model["transitions"]
    ]
    result = Fraction(0)
    for states in itertools.product(range(len(initial)), repeat=len(word) + 1):
        product = initial[states[0]]
        for index, symbol in enumerate(word):
            product *= transitions[symbol][states[index]][states[index + 1]]
        result += product * final[states[-1]]
    return str(result)


def compare(query):
    alphabet = query["alphabet"]
    left, right = query["left"], query["right"]
    horizon = len(left["initial"]) + len(right["initial"]) - 1
    if horizon > 5 or len(alphabet) > 3:
        raise ValueError("This oracle is bounded to the small frozen comparisons")
    examined = 0
    first_mismatch = None
    for length in range(horizon + 1):
        for word in itertools.product(range(len(alphabet)), repeat=length):
            observed_left = weight(left, word)
            observed_right = weight(right, word)
            examined += 1
            if first_mismatch is None and observed_left != observed_right:
                first_mismatch = {
                    "word": [alphabet[symbol] for symbol in word],
                    "left_value": observed_left,
                    "right_value": observed_right,
                }
    return {"horizon": horizon, "words_examined": examined, "first_mismatch": first_mismatch}


if __name__ == "__main__":
    print(json.dumps(compare(json.load(sys.stdin))))
