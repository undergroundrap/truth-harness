import json
import sys


def multiply(left, right):
    return [[sum(a * b for a, b in zip(row, column)) for column in zip(*right)] for row in left]


def model(raw):
    return ([list(map(int, raw["initial"]))], [[*map(int, row)] for row in raw["transitions"][0]],
            [[int(value)] for value in raw["final"]])


def main():
    packet = json.load(sys.stdin)
    left = model(packet["query"]["left"])
    right = model(packet["query"]["right"])
    edited = model(packet["edited"]["right"])
    rank = len(left[0][0])
    scale = int(packet["rate"])
    identity = [[int(i == j) for j in range(rank)] for i in range(rank)]
    B = [[int(i == j) + (-1)**j for j in range(rank)] for i in range(rank)]
    inverse = [[int(i == j) - (-1)**j for j in range(rank)] for i in range(rank)]
    assert multiply(B, inverse) == multiply(inverse, B) == identity
    assert multiply(left[0], B) == right[0]
    assert multiply(multiply(inverse, left[1]), B) == right[1]
    assert multiply(inverse, left[2]) == right[2]

    a, b, c = left[0], right[0], edited[0]
    first = None
    for length in range(2 * rank + 1):
        x, y, changed = multiply(a, left[2])[0][0], multiply(b, right[2])[0][0], multiply(c, edited[2])[0][0]
        assert x == y == (scale**length if length % rank == 0 else 0)
        if first is None and x != changed:
            first = length
        a, b, c = multiply(a, left[1]), multiply(b, right[1]), multiply(c, edited[1])
    print(json.dumps({"conjugacy_checked": True, "compared_words": 2 * rank + 1,
                      "first_distinguishing_length": first}))


if __name__ == "__main__":
    main()
