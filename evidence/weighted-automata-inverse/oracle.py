import itertools
import json
import sys
from fractions import Fraction
from functools import cache


def evaluator(node):
    op = node["op"]
    if op == "scalar":
        value = Fraction(node["value"])
        return lambda word: 0 if word else value
    if op == "letter":
        value = Fraction(node["weight"])
        return lambda word: value if word == (node["symbol"],) else 0
    if op == "add":
        terms = [evaluator(part) for part in node["terms"]]
        return cache(lambda word: sum(term(word) for term in terms))
    if op == "concat":
        factors = [evaluator(part) for part in node["factors"]]

        @cache
        def multiply(index, word):
            if index + 1 == len(factors):
                return factors[index](word)
            return sum(factors[index](word[:end]) * multiply(index + 1, word[end:])
                       for end in range(len(word) + 1))
        return lambda word: multiply(0, word)

    body = evaluator(node["body"])
    if op == "inverse":
        constant = Fraction(body(()))
        assert constant

        @cache
        def reciprocal(word):
            if not word:
                return 1 / constant
            return -sum(body(word[:k]) * reciprocal(word[k:]) for k in range(1, len(word) + 1)) / constant
        return reciprocal

    assert op == "star" and body(()) == 0

    @cache
    def star(word):
        if not word:
            return 1
        return sum(body(word[:k]) * star(word[k:]) for k in range(1, len(word) + 1))
    return star


def main():
    query = json.load(sys.stdin)
    left, right = evaluator(query["left"]), evaluator(query["right"])
    words = [word for length in range(6) for word in itertools.product(query["alphabet"], repeat=length)]
    mismatch = None
    for word in words:
        a, b = left(word), right(word)
        if a != b and mismatch is None:
            mismatch = {"word": list(word), "left_value": str(a), "right_value": str(b)}
    print(json.dumps({"words_examined": len(words), "first_mismatch": mismatch}))


if __name__ == "__main__":
    main()
