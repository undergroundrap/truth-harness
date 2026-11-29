import itertools
import json
import sys
from fractions import Fraction


def multiply(left, right):
    return [[sum(x * y for x, y in zip(row, column)) for column in zip(*right)] for row in left]


def reflections(case):
    axes = case["reflection_axes"]
    outputs = [Fraction(value) for value in case["outputs"]]
    def observe(word):
        state = 0
        for index in word:
            state = (axes[index] - state) % 4
        return outputs[state]

    constant = Fraction(1, 2)
    c = (observe(()) - observe((0,))) / 2
    d = (observe(()) - observe((1,))) / 2
    assert c and d
    for length in range(6):
        for word in itertools.product(range(2), repeat=length):
            assert observe(word) == constant + c * (-1)**word.count(0) + d * (-1)**word.count(1)
    def trace(word):
        return str(1 + (-1)**word.count(0) + (-1)**word.count(1))
    word = [case["alphabet"].index(letter) for letter in case["word"]]
    return {"trace": trace(word), "state_count": 3,
            "individual_traces": [trace([i]) for i in range(2)],
            "squared_traces": [trace([i, i]) for i in range(2)]}


def main():
    case = json.load(sys.stdin)
    if case.get("kind") == "reflections":
        print(json.dumps(reflections(case)))
        return
    half = case["half_period"]
    low = Fraction(case["low"])
    size = half + 1
    # x0 is a constant. The remaining coordinates delay the centered sequence,
    # with sign reversal upon wrapping. The full cycle has length 2*half.
    step = [[0] * size for _ in range(size)]
    step[0][0] = 1
    for j in range(1, half):
        step[j + 1][j] = 1
    step[1][half] = -1
    start = [[Fraction(1)] + [-(1 - low) / 2] * half]
    output = [[(1 + low) / 2], [1]] + [[0]] * (half - 1)
    state = start
    for k in range(4 * half):
        assert multiply(state, output)[0][0] == (low if k % (2 * half) < half else 1)
        state = multiply(state, step)
    power = [[int(i == j) for j in range(size)] for i in range(size)]
    for _ in range(case["steps"]):
        power = multiply(power, step)
    print(json.dumps({"trace": str(sum(power[i][i] for i in range(size))),
                      "state_count": size, "states_compared": 4 * half}))


if __name__ == "__main__":
    main()
