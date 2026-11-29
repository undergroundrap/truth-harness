"""Independent rational recurrence and trace powers for the frozen unary series."""
import json
import sys
from fractions import Fraction
from math import ceil

case = json.load(sys.stdin)
phase = Fraction(case["phase_factor"])
low = Fraction(case["low"])
half = case["half_period"]
assert half == 3
tail = case["exponential"]
tail_rate = Fraction(tail["transition"]) if tail else 0
tail_weight = Fraction(tail["initial"]) * Fraction(tail["final"]) if tail else 0

def coefficient(n):
    return phase ** n * (low if n % 6 < 3 else 1) + tail_weight * tail_rate ** n

# (x - phase) (x^3 + phase^3) annihilates the two-level sequence.
relation = [-phase ** 4, phase ** 3, Fraction(0), -phase, Fraction(1)]
if tail:
    relation = [a - tail_rate * b for a, b in zip([0] + relation, relation + [0])]

rank = len(relation) - 1
for i in range(31):
    assert sum(value * coefficient(i + j) for j, value in enumerate(relation)) == 0

minor = [[coefficient(i + j) for j in range(rank)] for i in range(rank)]
determinant = Fraction(1)
for j in range(rank):
    selected = next(i for i in range(j, rank) if minor[i][j])
    if selected != j:
        minor[j], minor[selected] = minor[selected], minor[j]
        determinant = -determinant
    pivot = minor[j][j]
    determinant *= pivot
    for i in range(j + 1, rank):
        scale = minor[i][j] / pivot
        minor[i] = [a - scale * b for a, b in zip(minor[i], minor[j])]
assert determinant

transition = [[Fraction(int(i + 1 == j)) for j in range(rank)]
              if i + 1 < rank else [-c for c in relation[:-1]] for i in range(rank)]
power = [[Fraction(int(i == j)) for j in range(rank)] for i in range(rank)]
for _ in range(case["power"]):
    power = [[sum(a * b for a, b in zip(row, col)) for col in zip(*transition)] for row in power]
trace = sum(power[i][i] for i in range(rank))
bounded = 0 <= phase <= 1 and 0 <= tail_rate <= 1
print(json.dumps({"rank": rank, "trace": str(trace), "minor_determinant": str(determinant),
                  "recurrence_samples": 31, "unit_bound_applies": bounded,
                  "lower_bound": rank + ceil(-trace) if bounded else None}))
