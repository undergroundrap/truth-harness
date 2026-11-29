"""Independent unary coefficient computation for the frozen unfolding."""
import json
import sys
from fractions import Fraction

suite = json.load(sys.stdin)
left = Fraction(suite["query"]["left"]["body"]["weight"])
right = suite["query"]["right"]["terms"][1]["factors"]
lead, repeat = Fraction(right[0]["weight"]), Fraction(right[1]["body"]["weight"])
edit = Fraction(suite["edit"]["weight"])
constant = Fraction(suite["query"]["right"]["terms"][0]["value"])
assert constant == 1
for length in range(1, 33):
    assert left ** length == lead * repeat ** (length - 1)
assert left != edit
print(json.dumps({"constant": str(constant), "word_lengths": 33, "edited": [str(left), str(edit)]}))
