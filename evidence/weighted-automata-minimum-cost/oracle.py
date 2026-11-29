import heapq
import json
import sys
from fractions import Fraction
from itertools import product


def amplitudes(model, word):
    """Keep individual walk contributions so cancellation remains observable."""
    walks = [(state, Fraction(initial)) for state, initial in enumerate(model["initial"])
             if Fraction(initial)]
    for symbol in word:
        walks = [(target, value * Fraction(weight))
                 for state, value in walks
                 for target, weight in enumerate(model["transitions"][symbol][state])
                 if Fraction(weight)]
    return [value * Fraction(model["final"][state]) for state, value in walks
            if Fraction(model["final"][state])]


def support_path(left, right, prices):
    """The single-initial and deterministic-support hypotheses make each live walk nonzero."""
    start, = [state for state, initial in enumerate(left["initial"]) if Fraction(initial)]
    assert all(not Fraction(final) for final in right["final"])
    transitions = [[tuple(target for target, weight in enumerate(row) if Fraction(weight))
                    for row in matrix] for matrix in left["transitions"]]
    assert all(len(neighbors) <= 1 for matrix in transitions for neighbors in matrix)
    queue = [(0, (), start)]
    seen = set()
    while queue:
        price, word, state = heapq.heappop(queue)
        if state in seen:
            continue
        seen.add(state)
        if Fraction(left["final"][state]):
            return price, word, len(seen)
        for symbol, matrix in enumerate(transitions):
            for target in matrix[state]:
                heapq.heappush(queue, (price + prices[symbol], word + (symbol,), target))
    raise AssertionError("Frozen oracle case has no witness")


def explicit_walk_oracle(left, right, prices, cap):
    assert 0 < cap <= 12 and all(price > 0 for price in prices)
    cheaper = 0
    cancellation = False
    answers = []
    for length in range(cap // min(prices) + 1):
        for word in product(range(len(prices)), repeat=length):
            cost = sum(prices[symbol] for symbol in word)
            if cost > cap:
                continue
            a, b = amplitudes(left, word), amplitudes(right, word)
            if cost < cap:
                cheaper += 1
                cancellation |= bool(a) and not sum(a)
            if sum(a) != sum(b):
                answers.append((cost, word))
    cost, word = min(answers)
    return cost, word, {"cheaper_words": cheaper, "nonzero_contributions_cancel": cancellation}


def main():
    packet = json.load(sys.stdin)
    query = packet["query"]
    left, right, alphabet = query["left"], query["right"], query["alphabet"]
    prices = [int(price) for price in query["letter_costs"]]
    if packet["oracle"] == "support-dijkstra":
        cost, word, settled = support_path(left, right, prices)
        _, shortest, _ = support_path(left, right, [1] * len(prices))
        details = {"states_settled": settled, "shortest_word": [alphabet[symbol] for symbol in shortest]}
    else:
        assert packet["oracle"] == "exhaustive-walks"
        cost, word, details = explicit_walk_oracle(left, right, prices, int(packet["cap"]))
    print(json.dumps({"oracle": packet["oracle"], "minimum_cost": str(cost),
                      "word": [alphabet[symbol] for symbol in word],
                      "left_value": str(sum(amplitudes(left, word))),
                      "right_value": str(sum(amplitudes(right, word))), **details}))


if __name__ == "__main__":
    main()
