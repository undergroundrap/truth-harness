import json
import sys
from collections import defaultdict
from fractions import Fraction
from functools import reduce


def add(left, right):
    out = defaultdict(Fraction, left)
    for word, value in right.items():
        out[word] += value
    return {word: weight for word, weight in out.items() if weight}


def concat(left, right):
    out = defaultdict(Fraction)
    for u, a in left.items():
        for v, b in right.items():
            out[u + v] += a * b
    return {word: weight for word, weight in out.items() if weight}


def expand(expr):
    op = expr["op"]
    if op == "scalar":
        return {(): Fraction(expr["value"])}
    if op == "letter":
        return {(expr["symbol"],): Fraction(expr["weight"])}
    terms = expr["terms"] if op == "add" else expr["factors"]
    return reduce(add if op == "add" else concat, (expand(term) for term in terms))


def commutative(poly):
    projection = defaultdict(Fraction)
    for word, coefficient in poly.items():
        projection[tuple(sorted(word))] += coefficient
    return {word: weight for word, weight in projection.items() if weight}


def main():
    query = json.load(sys.stdin)
    left, right = expand(query["left"]), expand(query["right"])
    alphabet = query["alphabet"]
    words = sorted(set(left) | set(right), key=lambda word: (len(word), tuple(alphabet.index(x) for x in word)))
    def values(word):
        return {"word": list(word), "left_value": str(left.get(word, 0)), "right_value": str(right.get(word, 0))}

    differences = [word for word in words if left.get(word, 0) != right.get(word, 0)]
    result = {"examined_support": len(words), "first_mismatch": values(differences[0]) if differences else None,
              "commutative_projection_equal": commutative(left) == commutative(right)}
    if differences and "letter_costs" in query:
        prices = dict(zip(alphabet, map(int, query["letter_costs"])))
        cost = lambda word: sum(prices[letter] for letter in word)
        chosen = min(differences, key=cost)
        result["cheapest"] = {**values(chosen), "minimum_cost": str(cost(chosen))}
    print(json.dumps(result))


if __name__ == "__main__":
    main()
