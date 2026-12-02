"""Regenerate the repo's tiny ChoiceTest fixture and replay just PrefixClosure."""
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parents[2]
sys.path.insert(0, str(REPO / "tools" / "bounded-minimum"))

from choice import PrefixClosure
from test_minimum import ChoiceTest


def main():
    case = ChoiceTest("test_clean_prefix")
    try:
        case.setUp()
        basis = [(op.opcode, op.dst, op.src, op.raw.hex()) for op in case.basis]
        expected = [("xchg", 0, 1, "92"), ("xchg", 0, 2, "96"), ("xchg", 0, 3, "97")]
        if basis != expected:
            raise RuntimeError("One-byte fixture instruction basis changed")
        fixture_pins = [case.seed, case.next]
        files = [f"layer-{i}.bin" for i in range(2)]
        layers = [(case.root / name).read_bytes() for name in files]
        if sys.argv[1:]:
            raise RuntimeError("Unexpected arguments")
        saved = ROOT / "evidence" / "choice"
        if any((saved / name).read_bytes() != data for name, data in zip(files, layers, strict=True)):
            raise RuntimeError("Saved layers differ from the repository fixture")
        closure = PrefixClosure(saved, case.basis, through=1)
        for cost, pin in enumerate(fixture_pins):
            result = closure.check(cost, pin)
            if result.kind != "bound" or result.lower_bound != 2:
                raise RuntimeError(f"Unexpected prefix result at label {cost}: {result}")
        if closure.edges != 3:
            raise RuntimeError("Unexpected fixture edge count")
        print("CHOICE_ONE_BYTE_PREFIX_CLOSURE_PASS", json.dumps({
            "basis": basis, "budget": 1, "successors": closure.edges, "layers": fixture_pins,
        }))
    finally:
        case.doCleanups()


if __name__ == "__main__":
    main()
