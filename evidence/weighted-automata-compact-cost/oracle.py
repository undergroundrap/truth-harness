"""Independently check signed conjugacy and the original cycles' first disagreement."""
import json
import sys

task = json.load(sys.stdin)
s = task["suite"]
n = s["states_per_model"]
rate = int(s["rate"])
left, right = task["left"], task["right"]
transposed_change = [[int(i == j) + (-1) ** j for j in range(n)] for i in range(n)]
inverse = [[int(i == j) - (-1) ** j for j in range(n)] for i in range(n)]

def product(a, b):
    return [[sum(x * y for x, y in zip(row, column)) for column in zip(*b)] for row in a]

identity = [[int(i == j) for j in range(n)] for i in range(n)]
right_wrap = int(s["wrap_weights"][1])
base = [[rate * int(j == ((i + 1) % n)) * (right_wrap if i + 1 == n else 1)
         for j in range(n)] for i in range(n)]
actual = [list(map(int, row)) for row in right["transitions"][0]]
assert product(transposed_change, inverse) == identity
assert product(inverse, transposed_change) == identity
assert product(transposed_change, actual) == product(base, transposed_change)
assert list(map(int, right["initial"])) == transposed_change[0]
assert list(map(int, right["final"])) == [row[-1] for row in inverse]
assert right["transitions"][1] == left["transitions"][1]
assert left["initial"] == list(map(str, identity[0])) and left["final"] == list(map(str, identity[-1]))
left_wrap = int(s["wrap_weights"][0])
assert left["transitions"][0] == [[str(rate * int(j == ((i + 1) % n)) * (left_wrap if i + 1 == n else 1))
                                   for j in range(n)] for i in range(n)]
assert left["transitions"][1] == [[str(i * int(s["stationary_weight"])) for i in row] for row in identity]
length = 2 * n - 1
assert task["word"] == ["a"] * length
assert s["letter_costs"] == ["1", "1"]
# There is no difference until an advance reaches the final position after the first wrap.
# Fewer than length letters contain at most length - 1 advances.
values = [str(rate ** length * int(wrap)) for wrap in s["wrap_weights"]]
print(json.dumps({"minimum_cost": str(length), "values": values, "shorter_words_covered": str(2 ** length - 1)}))
