"""Independent path dynamic programming on the explicit edge multigraph."""
from collections import defaultdict
from itertools import product
import json
import sys

data = json.load(sys.stdin)
alphabet = data["alphabet"]
prices = dict(zip(alphabet, map(int, data["prices"])))
stage_count = data["stages"]

def coefficient(graph, word):
    current = {graph["source"]: 1}
    for label in word:
        following = defaultdict(int)
        for edge in graph["edges"]:
            if edge["label"] == label:
                following[edge["to"]] += current.get(edge["from"], 0) * int(edge["multiplicity"])
        current = following
    return current.get(graph["sink"], 0)

differences = []
expanded = 0
examined = 0
for length in range(stage_count + 1):
    for word in product(alphabet, repeat=length):
        examined += 1
        expected = coefficient(data["chain"], word)
        expanded += expected
        for kind in ("split", "routed"):
            assert coefficient(data[kind], word) == expected
        actual = coefficient(data["edited"], word)
        if actual != expected:
            differences.append((sum(prices[letter] for letter in word), word, expected, actual))
assert differences
minimum = min(record[0] for record in differences)
# Topological layering places all accepted paths at exactly stage_count, including the edit.
print(json.dumps({"word_probes": examined, "total_expanded_paths": str(expanded), "minimum_cost": str(minimum),
                  "distinguishing_words": [word for cost, word, _, _ in differences if cost == minimum],
                  "differences": len(differences)}))
