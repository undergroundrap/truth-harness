"""Small coverage regressions. Full packets and actual kernel replay are separate."""
from copy import deepcopy
import json
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch

from choice import (LAYOUT, START, ChoiceDomain, Instruction, PrefixClosure, accepting,
                    check_elf)
from closure_sorting import CASE_CERT, ENCODING, scope_definition, verify
from minimum import CERT, SCOPE, Incumbent, Reject, audit, file_digest
from sign import FORMS, OPS, TERM_COST, SignDomain


def write_json(path, value):
    path.write_text(json.dumps(value), encoding="utf-8")


class ScratchTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)


class SignTest(ScratchTest):
    def setUp(self):
        super().setUp()
        scope = {
            "format": SCOPE, "study": "hum-sign-2844", "cost": TERM_COST,
            "grammar": {"constants": [0, 1, 2], "predicates": ["Lt", "Le", "Eq", "Ne", "Ge", "Gt"],
                        "binary": list(OPS), "forms": FORMS},
            "semantics": {"classOrder": ["negative", "zero", "positive"], "width": 64,
                          "targetVector": [0, 1, 2],
                          "predicates": dict(zip(("Lt", "Le", "Eq", "Ne", "Ge", "Gt"),
                                                 ([1, 0, 0], [1, 1, 0], [0, 1, 0],
                                                  [1, 0, 1], [0, 1, 1], [0, 0, 1])))},
            "eligibility": {"target": "x86_64-unknown-linux-gnu"},
            "pins": {"winnerTerm": "532", "proofImage": "fixture", "proofs": {}},
        }
        self.scope = scope
        self.local = self.root / "local"
        self.local.mkdir()
        self.winner = b"\x01\x02"
        reference = b"\x03\x04\x05"
        (self.root / "winner.bin").write_bytes(self.winner)
        (self.root / "baseline.bin").write_bytes(reference)
        alphabet = SignDomain(self.root, scope, ir_only=True)
        (self.local / "ir.tsv").write_text(alphabet.ir())
        target = scope["eligibility"]["target"]
        (self.root / "effective-settings.txt").write_text(f"target={target}\n")
        control = "abcd"
        history = [f"control\t{control}"]
        observed = [f"target\t{target}", f"body\tcontrol\t2\t0\t{control}"]
        rows = []
        for key, (_, term, vector) in alphabet.terms.items():
            if key in alphabet.matching:
                body = self.winner if key == "532" else b"\x10" + int(key).to_bytes(2, "big")
                history.append(f"candidate\t{key}\t{term}\t{body.hex()}")
                observed.append(f"body\t{key}\t{len(body)}\t0\t{body.hex()}")
                witness = {"kind": "emitted", "body": body.hex(), "cost": len(body)}
            elif vector == (0, 1, 2):
                witness = {"kind": "known-control-source-exclusion"}
            else:
                witness = {"kind": "semantic-mismatch", "vector": list(vector)}
            rows.append({"id": key, "term": term, "witness": witness})
        history.append(f"summary\t{len(rows)}\t{len(alphabet.matching)}\t2")
        (self.root / "terms.tsv").write_text("\n".join(history) + "\n")
        (self.local / "observed.tsv").write_text("\n".join(observed) + "\n")
        for label, body in (("winner", self.winner), ("reference", reference)):
            literal = ", ".join(f"0x{b:02x}" for b in body)
            challenge = self.root / f"{label}-challenge.lean"
            challenge.write_text(f"def body : List Nat := [{literal}]\n"
                                 "theorem checks :\n"
                                 "    (∀ word : BitVec 64, interpret body word = target word)\n",
                                 encoding="utf-8")
            spec = {"challengeSha256": file_digest(challenge), "exportSha256": "fixture-export",
                    "theorem": "Fixture.checks", "model": "interpret", "literal": "body"}
            scope["pins"]["proofs"][label] = spec
            # This is a synthetic trusted replay receipt. The separate offline run uses real kernels.
            write_json(self.local / f"{label}-replay.json", {
                "challenge_sha256": spec["challengeSha256"], "solution_export_sha256": spec["exportSha256"],
                "image": "fixture", "theorem": "Fixture.checks", "status": "accepted",
                "trust": "proved", "proof_checker_backed": True, "kernels": ["lean", "nanoda"],
            })
        scope["pins"]["files"] = {entry.name: file_digest(entry) for entry in self.root.iterdir()
                                  if entry.is_file()}
        self.scope_file = self.root / "scope.json"
        write_json(self.scope_file, scope)
        self.pin = file_digest(self.scope_file)
        self.cert = {"format": CERT, "scopeSha256": self.pin, "cost": TERM_COST, "rows": rows,
                     "incumbent": {"body": self.winner.hex(), "cost": 2, "witness": {"proof": "winner"}}}

    def verify(self, local=True, cert=None):
        domain = SignDomain(self.root, self.scope, local_observations=self.local if local else None)
        with patch("sign.admitted", return_value=True):
            return audit(self.scope_file, self.pin, self.cert if cert is None else cert, domain)

    def test_clean(self):
        self.assertEqual(self.verify()["status"], "VERIFIED")

    def test_missing_observations_do_not_admit_packet_receipts(self):
        # Copy the same receipts into the submission directory; only explicitly supplied local outputs count.
        for path in self.local.iterdir():
            (self.root / path.name).write_bytes(path.read_bytes())
        result = self.verify(local=False)
        self.assertEqual(result["status"], "INCONCLUSIVE")
        self.assertEqual(result["coverage"]["firstUnresolved"][0]["id"], "incumbent")

    def test_same_count_duplicate_and_witness_substitution(self):
        for witness_only, reason in ((False, "DUPLICATE_CANDIDATE 272"), (True, "SAVED_BODY_DRIFT 730")):
            with self.subTest(witness_only=witness_only):
                cert = deepcopy(self.cert)
                if witness_only:
                    cert["rows"][730]["witness"] = deepcopy(cert["rows"][272]["witness"])
                else:
                    cert["rows"][730] = deepcopy(cert["rows"][272])
                path = self.root / "mutant.json"
                write_json(path, cert)
                # Bind the fresh transport digest, then send the packet to the coverage checker.
                seal = file_digest(path)
                self.assertNotEqual(seal, file_digest(self.write_original()))
                self.assertEqual(len(cert["rows"]), len(self.cert["rows"]))
                with self.assertRaisesRegex(Reject, reason):
                    self.verify(cert=json.loads(path.read_text()))

    def write_original(self):
        path = self.root / "clean.json"
        write_json(path, self.cert)
        return path

    def test_accepted_receipt_for_another_body_fails(self):
        self.cert["incumbent"]["witness"] = {"proof": "reference"}
        with self.assertRaisesRegex(Reject, "PROOF_BODY_MISMATCH"):
            self.verify()


class ChoiceTest(ScratchTest):
    def setUp(self):
        super().setUp()
        self.basis = tuple(Instruction("xchg", 0, index, bytes((opcode,)))
                           for index, opcode in ((1, 0x92), (2, 0x96), (3, 0x97)))
        g, e, f, d, r = START
        self.successors = [(e, g, f, d, r), (f, e, g, d, r), (d, e, f, g, r)]
        self.seed = self.layer(0, [START])
        self.next = self.layer(1, self.successors)

    def layer(self, cost, states):
        path = self.root / f"layer-{cost}.bin"
        path.write_bytes(b"".join(LAYOUT.pack(*state) for state in states))
        return {"kind": "closed-prefix-labels", "layerSha256": file_digest(path),
                "states": len(states)}

    def verify_prefix(self):
        # Test the real adapter-to-coverage path at one byte, with a fixture incumbent.
        adapter = object.__new__(ChoiceDomain)
        adapter.closure = PrefixClosure(self.root, self.basis, through=1)
        scope = {"format": SCOPE, "study": "choice-prefix-fixture", "grammar": {},
                 "semantics": {}, "eligibility": {}, "cost": {"metric": "bytes"}, "pins": {}}
        path = self.root / "scope.json"
        write_json(path, scope)
        pin = file_digest(path)
        witnesses = [self.seed, self.next, {"kind": "verified-incumbent-cost"}]
        rows = [{"id": key, "term": term, "witness": witness}
                for (key, term), witness in zip(adapter.obligations(scope), witnesses, strict=True)]
        cert = {"format": CERT, "scopeSha256": pin, "cost": scope["cost"], "rows": rows,
                "incumbent": {"body": "9090", "cost": 2, "witness": {}}}
        fixture = Incumbent(True, "elf-window", "fixture")
        with patch.object(adapter, "check_incumbent", return_value=fixture):
            return audit(path, pin, cert, adapter), adapter.closure.edges

    def test_clean_prefix(self):
        result, edges = self.verify_prefix()
        self.assertEqual(result["status"], "VERIFIED")
        self.assertEqual(result["coverage"]["leastObservedCostBound"], 2)
        self.assertEqual(edges, 3)

    def test_missing_layer_names_obligation(self):
        (self.root / "layer-1.bin").unlink()
        result, _ = self.verify_prefix()
        self.assertEqual(result["status"], "INCONCLUSIVE")
        gaps = result["coverage"]["firstUnresolved"]
        self.assertIn("label-1", next(gap["reason"] for gap in gaps if gap["id"] == "1"))

    def test_same_count_duplicate_in_resealed_layer(self):
        _, duplicate, third = self.successors
        witness = self.layer(1, [duplicate, duplicate, third])
        self.assertEqual(witness["states"], 3)
        self.assertNotEqual(witness["layerSha256"], self.next["layerSha256"])
        with self.assertRaisesRegex(Reject, "CHOICE_LAYER_ORDER 1"):
            PrefixClosure(self.root, self.basis, through=1)
        self.layer(1, [duplicate, third])
        closure = PrefixClosure(self.root, self.basis, through=1)
        with self.assertRaisesRegex(Reject, "CHOICE_CLOSURE_MISSING_SUCCESSOR label=0 op=92"):
            closure.check(0, self.seed)

    def test_equivalent_body_still_needs_exact_elf_binding(self):
        actual = bytes.fromhex("89f731c721d731c7")
        other = bytes.fromhex("89c731f721d731c7")
        # Both programs satisfy Choice. Only one is at the pinned window address.
        domain = object.__new__(ChoiceDomain)
        domain.basis = tuple(Instruction(op, dst, src, bytes.fromhex(raw)) for op, dst, src, raw in (
            ("mov", 3, 2, "89f7"), ("mov", 3, 0, "89c7"), ("xor", 3, 0, "31c7"),
            ("xor", 3, 2, "31f7"), ("and", 3, 1, "21d7")))
        self.assertTrue(accepting(domain.decode(actual)))
        self.assertTrue(accepting(domain.decode(other)))
        segment = actual + bytes.fromhex("01df4401d74589d8")
        elf = bytearray(128)
        elf[:6] = b"\x7fELF\x02\x01"
        struct.pack_into("<H", elf, 18, 62)
        struct.pack_into("<Q", elf, 32, 64)
        struct.pack_into("<HH", elf, 54, 56, 1)
        struct.pack_into("<IIQQQQ", elf, 64, 1, 1, 128, 4096, 0, len(segment))
        evidence = self.root / "evidence/bodies"
        evidence.mkdir(parents=True)
        (evidence / "hum-release.elf").write_bytes(elf + segment)
        (evidence / "digest-checked.bin").write_bytes(segment)
        (evidence / "window.bin").write_bytes(actual)
        scope = {"eligibility": {"functionAddress": 4096, "functionSize": len(segment),
                                 "windowAddress": 4096, "windowBytes": 8, "functionFileOffset": 128}}
        with patch("choice.subprocess.check_output", return_value="1000 10 T hum_sha256::digest_checked\n"):
            self.assertEqual(check_elf(self.root, scope, actual), 128)
            with self.assertRaisesRegex(Reject, "CHOICE_INCUMBENT_BYTES_MISMATCH"):
                check_elf(self.root, scope, other)


class SortingClosureTest(ScratchTest):
    def setUp(self):
        super().setUp()
        self.scope = self.root / "scope.json"
        scope = scope_definition(4, 1, 5)
        write_json(self.scope, scope)
        self.layer_one = bytes.fromhex("dddd f3f3 f5f5 0fff 33ff 55ff")
        network = [[0, 1], [2, 3], [0, 2], [1, 3], [1, 2]]
        self.cert = {
            "format": CASE_CERT, "scopeSha256": file_digest(self.scope), "cost": scope["cost"],
            "rows": [
                {"id": "upper", "term": {"wireCount": 4, "cost": 5},
                 "witness": {"comparators": network}},
                self.layer(0, b"\xff\xff"),
                self.layer(1, self.layer_one),
            ],
        }

    def layer(self, depth, data):
        path = self.root / f"layer-{depth:02d}.bin"
        path.write_bytes(data)
        return {
            "id": f"lower.layer.{depth:02d}",
            "term": {"depth": depth, "wireCount": 4, "stateBytes": 2, "encoding": ENCODING},
            "witness": {"stateCount": len(data) // 2, "sha256": file_digest(path)},
        }

    def replay(self, cert, scope=None):
        scope = self.scope if scope is None else scope
        path = self.root / "certificate.json"
        write_json(path, cert)
        return verify(scope, file_digest(scope), path)

    def assert_gap(self, result, reason):
        self.assertEqual(result["status"], "INCONCLUSIVE")
        self.assertEqual(result["coverage"]["unresolved"],
                         [{"id": "lower.layer.01", "reason": reason}])

    def test_clean_layers(self):
        result = self.replay(self.cert)
        self.assertEqual(result["status"], "VERIFIED")
        self.assertEqual(result["closure"]["claimedInterval"], [2, 5])
        self.assertEqual(result["closure"]["checkedTransitions"], 6)

    def test_missing_evidence_names_obligation(self):
        short = dict(self.cert, rows=self.cert["rows"][:-1])
        self.assert_gap(self.replay(short), "MISSING_CANDIDATE")
        null = deepcopy(self.cert)
        null["rows"][-1]["witness"] = None
        self.assert_gap(self.replay(null), "MISSING_WITNESS")
        (self.root / "layer-01.bin").unlink()
        self.assert_gap(self.replay(self.cert), "MISSING_LAYER_FILE 1")

    def test_valid_shorter_budget_is_bound(self):
        short_scope = self.root / "short.json"
        scope = scope_definition(4, 0, 5)
        write_json(short_scope, scope)
        short = dict(self.cert, scopeSha256=file_digest(short_scope), cost=scope["cost"],
                     rows=self.cert["rows"][:-1])
        self.assertEqual(self.replay(short, short_scope)["closure"]["claimedInterval"], [1, 5])
        with self.assertRaisesRegex(Reject, "CERTIFICATE_SCOPE"):
            self.replay(short)
        short.update(scopeSha256=self.cert["scopeSha256"], cost=self.cert["cost"])
        self.assert_gap(self.replay(short), "MISSING_CANDIDATE")

    def test_resealed_state_mutation_rejects(self):
        for replacement in (b"", b"\x01\x00"):
            with self.subTest(replacement=replacement):
                self.cert["rows"][-1] = self.layer(1, replacement + self.layer_one[2:])
                with self.assertRaisesRegex(Reject, "MISSING_SUCCESSOR depth=1"):
                    self.replay(self.cert)

    def test_failing_witness_has_counterexample(self):
        self.cert["rows"][0]["witness"]["comparators"] = [[0, 1]] * 5
        result = self.replay(self.cert)
        self.assertEqual(result["status"], "COUNTEREXAMPLE")
        self.assertEqual(result["coverage"]["counterexamples"][0]["id"], "upper")


if __name__ == "__main__":
    unittest.main()
