import json
import sys
from fractions import Fraction


def main():
    packet = json.load(sys.stdin)
    query = packet["input"]
    models = [query["left"], query["right"]]
    size = len(models[0]["initial"])
    wraps = []
    factors = []
    assert sum(len(model["initial"]) for model in models) == packet["dimension"]
    assert query["letter_costs"] == ["1", "1"]
    for model in models:
        assert list(map(int, model["initial"])) == [1] + [0] * (size - 1)
        assert list(map(int, model["final"])) == [0] * (size - 1) + [1]
        a, b = model["transitions"]
        wraps.append(Fraction(a[-1][0]))
        factors.append(Fraction(b[0][0]))
        for i in range(size):
            assert list(map(Fraction, a[i])) == [
                (wraps[-1] if i == size - 1 else Fraction(1)) if j == (i + 1) % size else 0
                for j in range(size)]
            assert list(map(Fraction, b[i])) == [factors[-1] if i == j else 0 for j in range(size)]
    assert wraps[0] != wraps[1] and factors[0] == factors[1]
    # An a-count of size-1 is the first visible position. Exactly one full wrap produces the first disagreement.
    shortest = 2 * size - 1
    word = packet["word"]
    steps = word.count("a")
    assert steps == shortest and len(word) == shortest
    values = [str(wrap**(steps // size) * factor**word.count("b")) for wrap, factor in zip(wraps, factors)]
    print(json.dumps({"shortest_length": shortest, "values": values,
                      "shorter_words_covered": str(2**shortest - 1)}))


if __name__ == "__main__":
    main()
