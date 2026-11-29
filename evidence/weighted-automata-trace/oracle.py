import json
import math
import sys
from fractions import Fraction


def main():
    packet = json.load(sys.stdin)
    half = packet["half_period"]
    period = 2 * half
    low = Fraction(packet["low"])
    weights = [Fraction(weight) for weight in packet["weights"]]
    # Opposite phases see two low outputs. Other distinct phases see one.
    weighted_pairs = sum(weights[i] * weights[j] * (low**2 if abs(i - j) == half else low)
                         for i in range(period) for j in range(i))
    mass = sum(weights)
    trace_square = sum(weight**2 for weight in weights) + 2 * weighted_pairs
    quotient = mass**2 / trace_square
    print(json.dumps({"trace_diagonal_sum": str(mass), "trace_square": str(trace_square),
                      "trace_quotient": str(quotient), "lower_bound": math.ceil(quotient), "upper_bound": period}))


if __name__ == "__main__":
    main()
