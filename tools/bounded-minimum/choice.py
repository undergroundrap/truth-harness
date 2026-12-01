"""Choice adapter: verify byte-budget closure of exact five-mask states."""
import argparse
from dataclasses import dataclass
from itertools import combinations, product
import json
from pathlib import Path
import struct
import subprocess
import tempfile

from minimum import (Conclusion, Incumbent, audit, digest, file_digest, need,
                     pinned_scope, read_json, run_cli, same, shape)

REGS = ("eax", "edx", "esi", "edi", "r8d")
LAYOUT = struct.Struct("<5I")
MASK = 2**32 - 1
START = tuple(sum(1 << a for a in range(32) if a & (1 << r)) for r in range(5))
CHOICE = (START[1] & START[2]) | ((MASK ^ START[1]) & START[0])
COST = {"metric": "canonical-encoded-window-byte-count", "strictImprovement": "at-most-seven-bytes"}
GRAMMAR = {
    "registers": list(REGS),
    "orderedPair": ["mov", "and", "or", "xor"],
    "unary": ["not", "or-minus-one"],
    "unorderedDistinctPair": ["xchg"],
    "encoding": "reviewed shortest representative per semantic operation",
}


@dataclass(frozen=True)
class Instruction:
    opcode: str
    dst: int
    src: int | None
    raw: bytes

    @property
    def cost(self):
        return len(self.raw)


def assemble_basis():
    # A separate assembler, a uniform label/extent table, and a reviewed length rule.
    ast = [(op, d, s, f"{op} {REGS[d]},{REGS[s]}")
           for op, d, s in product(GRAMMAR["orderedPair"], range(5), range(5))]
    ast += [("not", d, None, f"not {r}") for d, r in enumerate(REGS)]
    ast += [("ones", d, None, f"or {r},-1") for d, r in enumerate(REGS)]
    ast += [("xchg", d, s, f"xchg {REGS[d]},{REGS[s]}")
            for d, s in combinations(range(5), 2)]
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        text = [".intel_syntax noprefix", ".text"]
        for i, (_, _, _, code) in enumerate(ast):
            name = f"th_op_{i:03}"
            text.extend((f".type {name}, @function", f"{name}:", code, f".size {name}, .-{name}"))
        (root / "ops.s").write_text("\n".join(text) + "\n")
        subprocess.run(["as", "--64", "-o", root / "ops.o", root / "ops.s"], check=True)
        subprocess.run(["objcopy", "-O", "binary", "-j", ".text", root / "ops.o", root / "ops.bin"], check=True)
        symbols = subprocess.check_output(["nm", "-S", "--defined-only", root / "ops.o"], text=True)
        section = (root / "ops.bin").read_bytes()
    extents = {}
    for line in symbols.splitlines():
        offset, extent, _, name = line.split()
        need(name not in extents, "ASSEMBLER_DUPLICATE_SYMBOL")
        extents[name] = int(offset, 16), int(extent, 16)
    need(len(extents) == len(ast) == 120, "CHOICE_INSTRUCTION_INVENTORY")
    cursor = 0
    instructions = []
    for i, (opcode, d, s, _) in enumerate(ast):
        offset, size = extents[f"th_op_{i:03}"]
        prefix = int(d == 4 or s == 4)
        base = 3 if opcode == "ones" else 1 if opcode == "xchg" and d == 0 else 2
        need(offset == cursor and size == base + prefix, "CANONICAL_ENCODING_EXTENT")
        instructions.append(Instruction(opcode, d, s, section[offset:offset + size]))
        cursor += size
    need(cursor == len(section) and len({op.raw for op in instructions}) == len(ast),
         "ASSEMBLER_INSTRUCTION_COLLISION_OR_TRAILING_BYTES")
    return tuple(instructions)


def step(st, instr):
    op, d, s = instr.opcode, instr.dst, instr.src
    a = st[d]
    if op == "not":
        result = a ^ MASK
    elif op == "ones":
        result = MASK
    else:
        b = st[s]
        if op == "xchg":
            return st[:d] + (b,) + st[d + 1:s] + (a,) + st[s + 1:]
        if op == "mov":
            result = b
        elif op == "and":
            result = a & b
        elif op == "or":
            result = a | b
        else:
            result = a ^ b
    return st[:d] + (result,) + st[d + 1:]


def accepting(st):
    return st[:3] == START[:3] and st[3] == CHOICE


def check_elf(folder, scope, raw):
    root = folder / "evidence" / "bodies"
    elf = root / "hum-release.elf"
    wanted = scope["eligibility"]
    text = subprocess.check_output(["nm", "-S", "--defined-only", "--demangle", elf], text=True)
    symbols = [line.split(maxsplit=3) for line in text.splitlines()]
    extent = [(int(row[0], 16), int(row[1], 16))
              for row in symbols if len(row) == 4 and row[3] == "hum_sha256::digest_checked"]
    symbol_addr, symbol_size = wanted["functionAddress"], wanted["functionSize"]
    address, size = wanted["windowAddress"], wanted["windowBytes"]
    need(extent == [(symbol_addr, symbol_size)] and symbol_addr <= address and
         address + size <= symbol_addr + symbol_size, "CHOICE_FUNCTION_EXTENT")
    blob = elf.read_bytes()
    need(blob[:6] == b"\x7fELF\x02\x01" and struct.unpack_from("<H", blob, 18)[0] == 62,
         "CHOICE_TARGET_MISMATCH")
    phoff = struct.unpack_from("<Q", blob, 32)[0]
    entry_size, nheaders = struct.unpack_from("<HH", blob, 54)
    offsets = []
    for i in range(nheaders):
        kind, flags, offset, vaddr, _, file_extent = struct.unpack_from("<IIQQQQ", blob, phoff + i * entry_size)
        if kind == 1 and flags & 1 and vaddr <= symbol_addr and symbol_addr + symbol_size <= vaddr + file_extent:
            offsets.append(offset + symbol_addr - vaddr)
    need(len(offsets) == 1 and offsets[0] == wanted["functionFileOffset"], "CHOICE_ELF_LOAD_RANGE")
    foff = offsets[0]
    woff = foff + address - symbol_addr
    need(blob[foff:foff + symbol_size] == (root / "digest-checked.bin").read_bytes() and
         blob[woff:woff + size] == raw and raw == (root / "window.bin").read_bytes() and len(raw) == size,
         "CHOICE_INCUMBENT_BYTES_MISMATCH")
    # The immediately following add sets arithmetic flags. R8D is next assigned from R11D.
    need(blob[woff + size:woff + size + 8] == bytes.fromhex("01df4401d74589d8"),
         "CHOICE_FLAG_AND_SCRATCH_CONTEXT")
    return woff


class PrefixClosure:
    """Replay a nonaccepting prefix cover using the fixed Choice semantics."""

    def __init__(self, directory, basis, through):
        self.through = through
        self.for_budget = [tuple(op for op in basis if op.cost <= remaining)
                           for remaining in range(through + 1)]
        self.layers = {}
        self.digests = {}
        self.label = {}
        self.edges = 0
        for cost in range(through + 1):
            path = directory / f"layer-{cost}.bin"
            if not path.is_file():
                continue
            with path.open("rb") as file:
                data = file.read(8 * 1024 * 1024 + 1)
            need(0 < len(data) <= 8 * 1024 * 1024 and len(data) % LAYOUT.size == 0,
                 "CHOICE_LAYER_EXTENT")
            states = list(LAYOUT.iter_unpack(data))
            need(all(a < b for a, b in zip(states, states[1:])), f"CHOICE_LAYER_ORDER {cost}")
            for state in states:
                need(state not in self.label, "CHOICE_DUPLICATE_STATE")
                self.label[state] = cost
            self.layers[cost] = states
            self.digests[cost] = digest(data)
        if 0 in self.layers:
            need(self.layers[0] == [START], "CHOICE_INITIAL_STATE_MISSING")

    def missing(self, cost):
        return f"provide the label-{cost} semantic state layer and check every affordable successor through byte {self.through}"

    def check(self, cost, witness):
        shape(witness, "kind layerSha256 states", "CHOICE_LAYER_WITNESS")
        need(witness["kind"] == "closed-prefix-labels", "CHOICE_CLOSURE_CONTRACT")
        if cost not in self.layers:
            return Conclusion("unresolved", self.missing(cost))
        states = self.layers[cost]
        need(witness["layerSha256"] == self.digests[cost] and
             type(witness["states"]) is int and witness["states"] == len(states), "CHOICE_LAYER_PIN_MISMATCH")
        for state in states:
            need(not accepting(state), f"CHOICE_CLOSURE_CONTAINS_ACCEPTING_STATE {cost}")
        if len(self.layers) != self.through + 1:
            return Conclusion("unresolved", "supply each affordable target layer before checking closure")
        for state in states:
            for ins in self.for_budget[self.through - cost]:
                dest = step(state, ins)
                distance = self.label.get(dest)
                need(distance is not None and distance <= cost + ins.cost,
                     f"CHOICE_CLOSURE_MISSING_SUCCESSOR label={cost} op={ins.raw.hex()} state={LAYOUT.pack(*state).hex()}")
                self.edges += 1
        return Conclusion("bound", "closure and nonacceptance covered all affordable successors", self.through + 1)


class ChoiceDomain:
    def __init__(self, folder, scope):
        self.root = folder
        need(scope["study"] == "sha256-choice-window" and same(scope["cost"], COST) and
             same(scope["grammar"], GRAMMAR) and scope["eligibility"]["strictByteBudget"] == 7 and
             scope["eligibility"]["windowBytes"] == 8, "CHOICE_SCOPE_UNSUPPORTED")
        need(scope["semantics"]["wordBits"] == 32 and scope["semantics"]["assignmentCount"] == 32 and
             scope["semantics"]["liveOutputs"] == ["eax", "edx", "esi", "edi"] and
             scope["semantics"]["inputNames"] == ["g", "e", "f", "arbitrary", "arbitrary"],
             "CHOICE_SEMANTICS_UNSUPPORTED")
        for name, expected in scope["pins"]["files"].items():
            need(file_digest(folder / "evidence" / name) == expected, f"CHOICE_INPUT_DRIFT {name}")

        self.basis = assemble_basis()
        self.closure = PrefixClosure(folder / "closure", self.basis, through=7)

    def obligations(self, scope):
        through = self.closure.through
        for cost in range(through + 1):
            yield str(cost), {"prefixLabel": cost, "maximumBytes": through}
        yield "elf-window", {"incumbentWindowBytes": through + 1}

    def body_cost(self, scope, raw):
        return len(raw)

    def decode(self, raw):
        state, pos = START, 0
        while pos < len(raw):
            options = [op for op in self.basis if raw.startswith(op.raw, pos)]
            need(len(options) == 1, "CHOICE_BODY_OUTSIDE_GRAMMAR")
            op = options[0]
            state, pos = step(state, op), pos + op.cost
        return state

    def check_incumbent(self, scope, incumbent, raw):
        need(incumbent["witness"] == {"kind": "elf-window-exact-bit-semantics"},
             "CHOICE_INCUMBENT_WITNESS")
        offset = check_elf(self.root, scope, raw)
        need(accepting(self.decode(raw)), "CHOICE_INCUMBENT_SEMANTICS_REJECTED")
        return Incumbent(True, "elf-window",
                         f"ELF offset {offset}, exact canonical bytes satisfy all 32 one-bit inputs")

    def missing_obligation(self, scope, key, term):
        return ("record the pinned incumbent window cost" if key == "elf-window"
                else self.closure.missing(term["prefixLabel"]))

    def check_witness(self, scope, key, term, witness, threshold):
        need(threshold == self.closure.through + 1, "CHOICE_CLOSURE_CONTRACT")
        if key == "elf-window":
            need(witness == {"kind": "verified-incumbent-cost"},
                 "CHOICE_INCUMBENT_COST_WITNESS")
            return Conclusion("bound", f"the exact admitted window has {threshold} bytes", threshold)
        return self.closure.check(term["prefixLabel"], witness)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("scope_pin")
    parser.add_argument("certificate", type=Path)
    args = parser.parse_args()
    scope_path = args.folder / "scope.json"
    scope = pinned_scope(scope_path, args.scope_pin)
    domain = ChoiceDomain(args.folder, scope)
    result = audit(scope_path, args.scope_pin, read_json(args.certificate), domain)
    result.update(
        instructionEncodings=len(domain.basis),
        distinctLabelsByCost=[len(domain.closure.layers.get(c, ())) for c in range(8)],
        checkedTransitions=domain.closure.edges,
    )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    run_cli(main)
