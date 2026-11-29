"""Compute traces on the independent four-dimensional phase subspace plus tail."""
from fractions import Fraction
import json
import sys

data = json.load(sys.stdin)
phases = data["phase_count"]
half = phases // 2
assert phases == 6
axes = dict(zip(data["alphabet"], data["axes"]))
tail_weight = dict(zip(data["alphabet"], map(Fraction, data["tail"]["transitions"])))

def trace(word):
    """Use the constant function and three signed opposite-phase coordinate functions."""
    def reflect(start):
        for symbol in word:
            start = (axes[symbol] - start) % phases
        return start
    diagonal = 1
    for j in range(half):
        actual = reflect(j)
        diagonal += int(actual == j) - int(actual == j + half)
        assert (reflect(j + half) - actual) % phases == half
    extra = Fraction(1)
    for symbol in word:
        extra *= tail_weight[symbol]
    return str(diagonal + extra)

print(json.dumps({"trace": trace(data["shift"]),
                  "repeat_traces": [trace(case["word"]) for case in data["expected"]["repeat_checks"]]}))
