import itertools
import json
import sys
from fractions import Fraction


def decode(model):
    return ([Fraction(x) for x in model["initial"]],
            [[[Fraction(x) for x in row] for row in matrix] for matrix in model["transitions"]],
            [Fraction(x) for x in model["final"]])


def dot(row, column):
    return sum(x * y for x, y in zip(row, column))


def forward(model, word):
    row, matrices, _ = model
    for symbol in word:
        row = [dot(row, column) for column in zip(*matrices[symbol])]
    return row


def backward(model, word):
    _, matrices, column = model
    for symbol in reversed(word):
        column = [dot(row, column) for row in matrices[symbol]]
    return column


def rank(rows):
    rows = [list(row) for row in rows]
    position = 0
    for col in range(len(rows[0])):
        candidate = next((i for i in range(position, len(rows)) if rows[i][col]), None)
        if candidate is None:
            continue
        rows[position], rows[candidate] = rows[candidate], rows[position]
        divisor = rows[position][col]
        for i in range(position + 1, len(rows)):
            factor = rows[i][col] / divisor
            rows[i] = [a - factor * b for a, b in zip(rows[i], rows[position])]
        position += 1
    return position


def determinant(rows):
    if not rows:
        return Fraction(1)
    return sum((-1) ** index * entry * determinant([row[:index] + row[index+1:] for row in rows[1:]])
               for index, entry in enumerate(rows[0]))


def main():
    packet = json.load(sys.stdin)
    alphabet = packet["alphabet"]
    original = decode(packet["original"])
    reduced = decode(packet["minimized"])
    words = [word for length in range(len(original[0]) + 1)
             for word in itertools.product(range(len(alphabet)), repeat=length)]
    first_basis_words = [word for word in words if len(word) < len(original[0])]
    encode = lambda word: [alphabet.index(symbol) for symbol in word]
    selected = [encode(word) for word in packet["minor_words"]]
    han = [[dot(forward(original, x + y), original[2]) for y in selected] for x in selected]
    first_mismatch = next(([alphabet[i] for i in word] for word in words
                           if dot(forward(original, word), original[2]) != dot(forward(reduced, word), reduced[2])), None)
    print(json.dumps({"reachable_rank": rank([forward(original, word) for word in first_basis_words]),
                      "observable_rank": rank([backward(original, word) for word in first_basis_words]),
                      "minor_determinant": str(determinant(han)),
                      "compared_words": len(words), "first_mismatch": first_mismatch}))


if __name__ == "__main__":
    main()
