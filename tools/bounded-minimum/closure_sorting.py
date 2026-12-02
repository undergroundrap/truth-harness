"""Replay the upper witness and exact output-set layers of a sorting network."""
import argparse
from collections import Counter
from itertools import combinations, product
import json
from pathlib import Path
import struct

from minimum import Conclusion, coverage_rows, digest, need, pinned_scope, read_json, run_cli, same, shape

CASE_SCOPE = "truth-harness.bounded-coverage-scope.v1"
CASE_CERT = "truth-harness.bounded-coverage-certificate.v1"
STUDY = "sorting-network-output-set-closure-v1"
ENCODING = "strictly increasing unsigned little-endian output masks"
STATE_CAP = 1_000_000
EXIT = {"VERIFIED": 0, "COUNTEREXAMPLE": 2, "INCONCLUSIVE": 3}


def scope_definition(wires, budget, upper):
    need(type(wires) is int and 4 <= wires <= 6, "UNSUPPORTED_WIRE_COUNT")
    need(type(budget) is int and type(upper) is int and 0 <= budget < upper <= 12,
         "UNSUPPORTED_COMPARATOR_BUDGET")
    return {
        "format": CASE_SCOPE, "study": STUDY,
        "grammar": {
            "wires": wires, "comparators": [list(pair) for pair in combinations(range(wires), 2)],
            "sequence": "ordered compare-exchanges; repeated pairs allowed", "symmetry": "none",
        },
        "semantics": {
            "inputs": "all binary words", "wireBit": "wire i is bit i of the word",
            "compareExchange": "min on lower-index wire; max on higher-index wire",
            "state": "mask bit x is set iff binary word x can be output",
            "initial": "all words before any exchange", "sort": "nondecreasing wire order",
            "layer": "exact distinct output sets after the given depth",
        },
        "eligibility": {"lowerBudget": budget, "upperCost": upper},
        "cost": {"metric": "total-comparator-count", "lowerBudget": budget, "upperCost": upper},
        "pins": {"layerEncoding": ENCODING, "stateBytes": (1 << wires) // 8},
    }


def scalar_run(network, bits):
    values = list(bits)
    for i, j in network:
        if values[i] > values[j]:
            values[i], values[j] = values[j], values[i]
    return values


def word(bits):
    return sum(bit << i for i, bit in enumerate(bits))


def image(state, singleton_targets):
    # An output set evolves by taking the union of its singleton images.
    result = 0
    while state:
        member = state & -state
        result |= singleton_targets[member.bit_length() - 1]
        state ^= member
    return result


def read_layer(path, witness, width):
    shape(witness, "stateCount sha256", "LAYER_WITNESS_SHAPE")
    count = witness["stateCount"]
    need(type(count) is int and 0 < count <= STATE_CAP, "LAYER_COUNT_LIMIT")
    need(not path.is_symlink(), "LAYER_SYMLINK")
    if not path.exists():
        return None
    need(path.is_file() and path.stat().st_size == count * width, f"LAYER_SIZE {path.name}")
    raw = path.read_bytes()
    need(digest(raw) == witness["sha256"], f"LAYER_DIGEST {path.name}")
    decoder = {2: "<H", 4: "<I", 8: "<Q"}[width]
    states = [state for state, in struct.iter_unpack(decoder, raw)]
    need(states[0] != 0 and all(a < b for a, b in zip(states, states[1:])),
         f"LAYER_ORDER_OR_DUPLICATE {path.name}")
    return set(states)


class ClosureDomain:
    def __init__(self, scope, root):
        need(type(scope["grammar"]) is dict and type(scope["eligibility"]) is dict,
             "CLOSURE_SCOPE_FIELDS")
        self.wires = scope["grammar"].get("wires")
        self.budget = scope["eligibility"].get("lowerBudget")
        self.upper = scope["eligibility"].get("upperCost")
        need(same(scope, scope_definition(self.wires, self.budget, self.upper)),
             "CLOSURE_SCOPE_TRANSLATION")
        self.root = root
        self.width = (1 << self.wires) // 8
        self.alphabet = tuple(combinations(range(self.wires), 2))
        self.words = [tuple((x >> i) & 1 for i in range(self.wires))
                      for x in range(1 << self.wires)]
        self.initial = (1 << len(self.words)) - 1
        self.sorted_mask = sum(1 << x for x, bits in enumerate(self.words)
                               if list(bits) == sorted(bits))
        self.transitions = {
            pair: [1 << word(scalar_run([pair], bits)) for bits in self.words]
            for pair in self.alphabet
        }
        self.layer_counts = []
        self.previous = None
        self.checked_transitions = 0
        self.network = None

    def obligations(self):
        yield "upper", {"wireCount": self.wires, "cost": self.upper}
        for depth in range(self.budget + 1):
            yield f"lower.layer.{depth:02d}", {
                "depth": depth, "wireCount": self.wires, "stateBytes": self.width,
                "encoding": ENCODING,
            }

    def check_upper(self, witness):
        shape(witness, "comparators", "UPPER_WITNESS_SHAPE")
        network = witness["comparators"]
        need(type(network) is list and len(network) == self.upper, "UPPER_COMPARATOR_COUNT")
        for pair in network:
            need(type(pair) is list and len(pair) == 2 and all(type(i) is int for i in pair)
                 and tuple(pair) in self.alphabet, "UPPER_COMPARATOR")
        for bits in self.words:
            result = scalar_run(network, bits)
            if result != sorted(bits):
                return Conclusion("counterexample", json.dumps({"input": bits, "output": result}))
        self.network = network
        return Conclusion("matched", "all binary inputs sorted by the supplied network")

    def check_layer(self, depth, witness):
        path = self.root / f"layer-{depth:02d}.bin"
        states = read_layer(path, witness, self.width)
        if states is None:
            return Conclusion("unresolved", f"MISSING_LAYER_FILE {depth}")
        if depth == 0:
            need(states == {self.initial}, "INITIAL_OUTPUT_SET")
        else:
            if len(self.layer_counts) != depth:
                return Conclusion("unresolved", f"PREVIOUS_LAYER_UNVERIFIED {depth - 1}")
            successors = set()
            for source in sorted(self.previous):
                for pair, targets in self.transitions.items():
                    target = image(source, targets)
                    need(target in states, f"MISSING_SUCCESSOR depth={depth} source={source:#x} "
                         f"comparator={pair[0]},{pair[1]} target={target:#x}")
                    successors.add(target)
            need(successors == states, f"EXTRA_STATE depth={depth}")
            self.checked_transitions += len(self.previous) * len(self.alphabet)

        self.previous = states
        self.layer_counts.append(len(states))
        if self.sorted_mask in states:
            return Conclusion("counterexample", f"replayed sorted output set at cheaper depth {depth}")
        return Conclusion("matched", f"exactly {len(states)} reachable output sets; no sorter")


def verify(scope_file, pin, certificate_file):
    scope = pinned_scope(scope_file, pin, format_name=CASE_SCOPE)
    certificate = read_json(certificate_file)
    shape(certificate, "format scopeSha256 cost rows", "CERTIFICATE_SHAPE")
    need(certificate["format"] == CASE_CERT and certificate["scopeSha256"] == pin,
         "CERTIFICATE_SCOPE")
    need(same(certificate["cost"], scope["cost"]), "COST_MODEL_MISMATCH")
    domain = ClosureDomain(scope, certificate_file.parent)
    expected = list(domain.obligations())
    records = coverage_rows(expected, certificate["rows"], allow_missing=True)
    counts = Counter()
    gaps = []
    counterexamples = []
    for key, term in expected:
        row = records.get(key)
        if row is None:
            answer = Conclusion("unresolved", "MISSING_CANDIDATE")
        elif row["witness"] is None:
            answer = Conclusion("unresolved", "MISSING_WITNESS")
        elif key == "upper":
            answer = domain.check_upper(row["witness"])
        else:
            answer = domain.check_layer(term["depth"], row["witness"])
        counts[answer.kind] += 1
        item = {"id": key, "reason": answer.reason}
        if answer.kind == "unresolved":
            gaps.append(item)
        elif answer.kind == "counterexample":
            counterexamples.append(item)

    status = "COUNTEREXAMPLE" if counterexamples else "INCONCLUSIVE" if gaps else "VERIFIED"
    return {
        "status": status, "scopeSha256": pin, "study": scope["study"], "cost": scope["cost"],
        "coverage": {"obligations": len(expected), "counts": dict(counts),
                     "unresolved": gaps, "counterexamples": counterexamples},
        "closure": {
            "wires": domain.wires, "lowerBudget": domain.budget, "upperCost": domain.upper,
            "binaryInputs": len(domain.words) if domain.network is not None else 0,
            "upperWitness": domain.network, "verifiedLayerCounts": domain.layer_counts,
            "checkedTransitions": domain.checked_transitions,
            "claimedInterval": [domain.budget + 1, domain.upper] if status == "VERIFIED" else None,
        },
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--scope", type=Path, required=True)
    cli.add_argument("--scope-sha256", required=True)
    cli.add_argument("--certificate", type=Path, required=True)
    args = cli.parse_args()
    verdict = verify(args.scope, args.scope_sha256, args.certificate)
    print(json.dumps(verdict, indent=2))
    raise SystemExit(EXIT[verdict["status"]])


if __name__ == "__main__":
    run_cli(main)
