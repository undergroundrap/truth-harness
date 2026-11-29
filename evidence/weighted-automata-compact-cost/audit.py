from fractions import Fraction
from itertools import product
import json
import sys

def values(model):
    return (list(map(Fraction, model["initial"])),
            [[list(map(Fraction, row)) for row in matrix] for matrix in model["transitions"]],
            list(map(Fraction, model["final"])))

def coefficient(model, word):
    initial, matrices, final = model
    row = initial
    for symbol in word:
        row = [sum(i * j for i, j in zip(row, col)) for col in zip(*matrices[symbol])]
    return sum(i * j for i, j in zip(row, final))

scores = []
for entry in json.load(sys.stdin):
    a, b = values(entry["left"]), values(entry["right"])
    fees = list(map(int, entry["letter_costs"]))
    costs, words = [], 0
    for size in range(len(a[0]) + len(b[0])):
        for word in product(range(2), repeat=size):
            words += 1
            if coefficient(a, word) != coefficient(b, word):
                costs.append(sum(fees[symbol] for symbol in word))
    scores.append([min(costs) if costs else None, words])
print(json.dumps(scores))
