"""Independent grammar projection and exact emitted-byte binding for frozen Hum sign."""
import argparse
from itertools import product
import json
import operator
from pathlib import Path
import re
import subprocess
import sys
import tempfile

from minimum import (Conclusion, Incumbent, audit, file_digest, need, pinned_scope,
                     read_json, run_cli, same, shape, unhex)

FORMS = ["atoms", "pair-interleaved-binary-and-select", "p-q-a-b-c-nested-both-orders"]
OPS = {"Add": operator.add, "Sub": operator.sub, "And": operator.and_,
       "Or": operator.or_, "Xor": operator.xor}
TERM_COST = {"metric": "complete-finalized-byte-count",
             "tieBreak": "frozen-zero-based-term-index", "baselineGate": "strictly-shorter"}
CONTROL_TERM = ("Binary", "Add", ("Flag", "Ge"), ("Flag", "Gt"))


def enumerate_algebra(spec):
    consts = [("Const", n) for n in spec["constants"]]
    atoms = consts + [("Flag", k) for k in spec["predicates"]]
    yield from atoms
    for left, right in product(atoms, repeat=2):
        for op in spec["binary"]:
            yield "Binary", op, left, right
        for predicate in spec["predicates"]:
            yield "Select", predicate, left, right
    for p, q, a, b, c in product(spec["predicates"], spec["predicates"], consts, consts, consts):
        inner = ("Select", q, a, b)
        yield "Select", p, inner, c
        yield "Select", p, c, inner


def render(t):
    return f"{t[0]}({', '.join(render(k) if isinstance(k, tuple) else str(k) for k in t[1:])})"


def excluded(t):
    return t == CONTROL_TERM or t == ("Binary", "Add", CONTROL_TERM[3], CONTROL_TERM[2])


def expanded(t, predicates):
    node, key = t[:2]
    if node == "Const":
        return (key,) * 3
    if node == "Flag":
        return tuple(predicates[key])
    left, right = (expanded(child, predicates) for child in t[2:])
    if node == "Select":
        return tuple(a if yes else b for yes, a, b in zip(predicates[key], left, right, strict=True))
    return tuple((OPS[key](a, b) + (1 << 63)) % (1 << 64) - (1 << 63)
                 for a, b in zip(left, right, strict=True))


def to_ir(t):
    nodes = []
    def append(text):
        nodes.append(text)
        return len(nodes) - 1

    def emit(n):
        kind, argument = n[:2]
        if kind == "Const":
            return append(f"const {argument}")
        if kind == "Flag":
            value = append(f"cmp0 {argument.lower()}")
            return append(f"extend {value}")
        a, b = (emit(c) for c in n[2:])
        if kind == "Binary":
            return append(f"{argument.lower()} {a} {b}")
        guard = append(f"cmp0 {argument.lower()}")
        return append(f"select {guard} {a} {b}")

    emit(t)
    return ";".join(nodes)


def admitted(body):
    with tempfile.NamedTemporaryFile() as f:
        f.write(body)
        f.flush()
        output = subprocess.check_output(
            ["objdump", "-D", "-z", "-b", "binary", "-mi386:x86-64", "-Mintel",
             "--no-show-raw-insn", f.name], text=True)
    code = [" ".join(m.split(maxsplit=1)) for m in
            re.findall(r"^\s*[0-9a-f]+:\s*(\S.*?)\s*$", output, re.M)]
    if code[:2] == ["push rbp", "mov rbp,rsp"] and code[-3:] == ["mov rsp,rbp", "pop rbp", "ret"]:
        code = code[2:-3]
    elif code[-1:] == ["ret"]:
        code = code[:-1]
    else:
        return False
    volatile = re.compile(r"(?:[er](?:ax|cx|si|di)|al|cl|sil|dil|r(?:8|9|10|11)[db]?)")
    immediate = re.compile(r"-?(?:[0-9]+|0x[0-9a-f]+)")
    mnemonics = re.compile(r"mov|movabs|movzx|test|cmp|add|sub|and|or|xor|lea|(?:set|cmov)(?:e|ne|s|ns|l|nl|le|nle|g|ge)")
    writes = 0
    for ins in code:
        op, _, operands = ins.partition(" ")
        if not operands or not mnemonics.fullmatch(op):
            return False
        dst, *tail = operands.split(",")
        if op == "mov" and dst == "QWORD PTR [rdx]":
            if len(tail) != 1 or not volatile.fullmatch(tail[0]):
                return False
            writes += 1
        elif op == "lea":
            base = re.fullmatch(r"\[([a-z0-9]+)(?:[+-]0x[a-f0-9]+)?\]", tail[0]) if len(tail) == 1 else None
            if not volatile.fullmatch(dst) or not base or not volatile.fullmatch(base[1]):
                return False
        elif any(not volatile.fullmatch(arg) and not immediate.fullmatch(arg) for arg in (dst, *tail)):
            return False
    return writes == 1


class SignDomain:
    def __init__(self, folder, scope, *, local_observations=None, ir_only=False):
        self.root = folder
        self.local_observations = local_observations
        g = scope["grammar"]
        need(scope["study"] == "hum-sign-2844" and same(scope["cost"], TERM_COST) and
             g["forms"] == FORMS and g["constants"] == [0, 1, 2] and
             g["predicates"] == ["Lt", "Le", "Eq", "Ne", "Ge", "Gt"] and g["binary"] == list(OPS),
             "SIGN_SCOPE_UNSUPPORTED")
        sem = scope["semantics"]
        needed = {"Lt": [1, 0, 0], "Le": [1, 1, 0], "Eq": [0, 1, 0],
                  "Ne": [1, 0, 1], "Ge": [0, 1, 1], "Gt": [0, 0, 1]}
        need(sem["classOrder"] == ["negative", "zero", "positive"] and sem["predicates"] == needed and
             sem["targetVector"] == [0, 1, 2] and sem["width"] == 64, "SIGN_SEMANTICS_UNSUPPORTED")
        self.terms = {str(i): (t, render(t), expanded(t, needed))
                      for i, t in enumerate(enumerate_algebra(g))}
        need(len(self.terms) == 2844 and len({v[1] for v in self.terms.values()}) == 2844,
             "SIGN_GRAMMAR_COVERAGE")
        self.matching = [i for i, (t, _, v) in self.terms.items() if v == (0, 1, 2) and not excluded(t)]
        self.fresh = {}
        if ir_only:
            return
        for name, expected in scope["pins"]["files"].items():
            need(file_digest(folder / name) == expected, f"SIGN_INPUT_DRIFT {name}")
        self.historical = self.read_history()
        if local_observations and all((local_observations / name).is_file()
                                      for name in ("ir.tsv", "observed.tsv")):
            self.fresh = self.read_fresh(scope)

    def ir(self):
        return "\n".join([f"control\t{to_ir(CONTROL_TERM)}", *(
            f"{i}\t{to_ir(self.terms[i][0])}" for i in self.matching)]) + "\n"

    def read_history(self):
        rows = [line.split("\t") for line in (self.root / "terms.tsv").read_text().splitlines()]
        need(rows[-1] == ["summary", str(len(self.terms)), str(len(self.matching)), "2"] and
             len(rows[0]) == 2 and rows[0][0] == "control", "HISTORICAL_SEARCH_RECORD")
        saved = {"control": unhex(rows[0][1])}
        order = []
        for row in rows[1:-1]:
            need(len(row) == 4 and row[0] == "candidate", "HISTORICAL_SEARCH_ROW")
            _, key, term, raw = row
            need(key in self.matching and key not in saved and term == self.terms[key][1], "HISTORICAL_TERM_BINDING")
            saved[key] = unhex(raw)
            order.append(key)
        need(order == self.matching, "HISTORICAL_CANDIDATE_MISSING_OR_REORDERED")
        return saved

    def read_fresh(self, scope):
        need((self.local_observations / "ir.tsv").read_text() == self.ir(), "ASSEMBLER_INPUT_DRIFT")
        observed, settings = {}, {}
        for line in (self.local_observations / "observed.tsv").read_text().splitlines():
            row = line.split("\t")
            if row[0] == "body":
                need(len(row) == 5, "EMISSION_ROW_SHAPE")
                _, key, extent, relocations, raw = row
                need(key in self.historical and key not in observed, "EMISSION_ROW_UNKNOWN_OR_DUPLICATED")
                machine = unhex(raw)
                need(extent == str(len(machine)) and relocations == "0", "FINALIZED_EXTENT_OR_RELOCATION")
                observed[key] = machine
            elif len(row) == 3 and row[0] in ("isa", "codegen"):
                name = row[0] + "." + row[1]
                need(name not in settings, "DUPLICATE_EMISSION_SETTING")
                settings[name] = {"true": "1", "false": "0"}.get(row[2], row[2])
            elif row == ["target", scope["eligibility"]["target"]]:
                need("target" not in settings, "DUPLICATE_EMISSION_TARGET")
                settings["target"] = row[1]
            else:
                raise Reject("EMISSION_HEADER_MISMATCH")
        expected = dict(line.split("=", 1) for line in
                        (self.root / "effective-settings.txt").read_text().splitlines()
                        if line.startswith(("isa.", "codegen.", "target=")))
        need(settings == expected, "CRANELIFT_SETTINGS_MISMATCH")
        return observed

    def obligations(self, scope):
        return ((key, value[1]) for key, value in self.terms.items())

    def body_cost(self, scope, raw):
        return len(raw)

    def missing_obligation(self, scope, key, term):
        return f"provide the checked disposition for term {key}, {term}"

    def check_witness(self, scope, key, term, witness, threshold):
        t, _, vector = self.terms[key]
        if vector != (0, 1, 2):
            need(same(witness, {"kind": "semantic-mismatch", "vector": list(vector)}),
                 f"WRONG_SEMANTIC_DISPOSITION {key}")
            return Conclusion("eliminated", "exact three-class semantics")
        if excluded(t):
            need(witness == {"kind": "known-control-source-exclusion"}, f"CONTROL_DISPOSITION {key}")
            return Conclusion("eliminated", "excluded by frozen source rule")
        shape(witness, "kind body cost", "SIGN_EMITTED_WITNESS")
        raw = unhex(witness["body"])
        need(witness["kind"] == "emitted" and type(witness["cost"]) is int and witness["cost"] == len(raw),
             f"ROW_COST_MISMATCH {key}")
        need(raw == self.historical[key], f"SAVED_BODY_DRIFT {key}")
        actual = self.fresh.get(key)
        if actual is None or actual != raw:
            return Conclusion("unresolved", f"re-emit term {key} with the pinned lowering and match its full finalized extent")
        size = len(actual)
        if size < threshold and (actual == self.historical["control"] or not admitted(actual)):
            return Conclusion("eliminated", "independently disassembled exclusion or control collision")
        return Conclusion("bound", f"term {key} requires an eligibility and semantic verdict", size)

    def check_incumbent(self, scope, incumbent, raw):
        key = scope["pins"]["winnerTerm"]
        need(raw == self.historical[key] and raw == (self.root / "winner.bin").read_bytes() and
             admitted(raw) and len(raw) < (self.root / "baseline.bin").stat().st_size,
             "INCUMBENT_BODY_OR_MACHINE_GRAMMAR")
        if self.fresh.get(key) != raw or self.fresh.get("control") != self.historical["control"]:
            return Incumbent(False, key, "match the independently finalized winner and known control")
        binding = incumbent["witness"]
        if binding is None:
            return Incumbent(False, key, "replay a theorem bound to the exact incumbent")
        shape(binding, "proof", "SIGN_PROOF_WITNESS")
        label = binding["proof"]
        need(label in ("winner", "reference"), "UNKNOWN_PROOF")
        spec = scope["pins"]["proofs"][label]
        challenge = self.root / f"{label}-challenge.lean"
        replay_file = self.local_observations / f"{label}-replay.json"
        if not replay_file.is_file():
            return Incumbent(False, key, "run the existing Lean and NanoDa proof replay")
        replay = read_json(replay_file)
        need(file_digest(challenge) == spec["challengeSha256"] and replay["challenge_sha256"] == spec["challengeSha256"] and
             replay["solution_export_sha256"] == spec["exportSha256"] and replay["image"] == scope["pins"]["proofImage"] and
             replay["theorem"] == spec["theorem"] and replay["status"] == "accepted" and replay["trust"] == "proved" and
             replay["proof_checker_backed"] is True and replay["kernels"] == ["lean", "nanoda"], "PROOF_REPLAY_BINDING")
        src = challenge.read_text(encoding="utf-8")
        literal = re.escape(spec["literal"])
        theorem = re.escape(spec["theorem"].rsplit(".", 1)[1])
        model = re.escape(spec["model"])
        pattern = rf"^theorem {theorem}\s*:\s*\(∀ (?P<arg>\w+) : BitVec 64, {model} {literal} (?P=arg) = "
        need(len(re.findall(pattern, src, re.M)) == 1, "PROOF_MISSING_ALL_INPUT_BODY")
        match = re.findall(rf"^def {literal} : List Nat := \[((?:0x[a-f0-9]{{2}}, )*0x[a-f0-9]{{2}})\]$", src, re.M)
        need(len(match) == 1 and bytes(int(x, 16) for x in match[0].split(", ")) == raw, "PROOF_BODY_MISMATCH")
        return Incumbent(True, key, f"{replay['theorem']} replayed in Lean and NanoDa against exact bytes")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="mode", required=True)
    for mode in ("ir", "verify"):
        command = commands.add_parser(mode)
        command.add_argument("folder", type=Path)
        command.add_argument("scope_pin")
        if mode == "verify":
            command.add_argument("certificate", type=Path)
            command.add_argument("--local-observations", type=Path,
                                 help="trusted outputs from the local emitter and kernel replays")
    args = parser.parse_args()
    scope_file = args.folder / "scope.json"
    scope = pinned_scope(scope_file, args.scope_pin)
    if args.mode == "ir":
        sys.stdout.write(SignDomain(args.folder, scope, ir_only=True).ir())
    else:
        domain = SignDomain(args.folder, scope, local_observations=args.local_observations)
        print(json.dumps(audit(scope_file, args.scope_pin, read_json(args.certificate), domain), indent=2))


if __name__ == "__main__":
    run_cli(main)
