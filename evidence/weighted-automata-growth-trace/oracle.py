"""Independently check diagonal conjugacy and the exact normalized trace."""
from fractions import Fraction
from math import ceil
import json
import sys

task = json.load(sys.stdin)
s = task["suite"]
p = list(map(Fraction, s["potential"]))
gamma = Fraction(s["growth_rate"])
plain, skew = task["plain"], task["skew"]
n = len(p)
for i in range(n):
    assert Fraction(plain["initial"][i]) == Fraction(skew["initial"][i]) * p[i]
    assert Fraction(plain["final"][i]) * p[i] == Fraction(skew["final"][i])
    weighted_outgoing = 0
    for j in range(n):
        actual = Fraction(skew["transitions"][0][i][j])
        assert actual * p[j] == Fraction(plain["transitions"][0][i][j]) * p[i]
        weighted_outgoing += actual * p[j]
    assert weighted_outgoing <= gamma * p[i]

assert s["half_period"] == 3 and len(s["shift"]) == 3
phase = Fraction(s["phase_factor"])
tail = Fraction(s["exponential"]["transition"])
# Opposite phase coordinate differences have third power -phase**3.
# The constant phase has third power +phase**3. The tail has eigenvalue tail.
trace = -2 * phase ** 3 + tail ** 3
norm = gamma ** len(s["shift"])
deficit = -trace / norm
print(json.dumps({"trace": str(trace), "normalized_deficit": str(deficit),
                  "bound": 5 + ceil(deficit), "conjugacy_entries": n * n}))
