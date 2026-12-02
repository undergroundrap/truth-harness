"""Check a finite coverage certificate against an independently derived domain."""
from collections import Counter
from dataclasses import dataclass
import hashlib
import json
import re
import sys

SCOPE = "truth-harness.bounded-minimum-scope.v1"
CERT = "truth-harness.bounded-minimum-certificate.v1"
MAX_JSON = 32 * 1024 * 1024


class Reject(ValueError):
    """A submitted claim contradicts the pinned definition or its evidence."""


def need(test, code):
    if not test:
        raise Reject(code)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def file_digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def unique_fields(entries):
    value = {}
    for key, item in entries:
        need(key not in value, f"DUPLICATE_JSON_KEY {key}")
        value[key] = item
    return value


def read_json_bytes(data):
    need(len(data) <= MAX_JSON, "JSON_LIMIT")
    try:
        return json.loads(data, object_pairs_hook=unique_fields)
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        raise Reject("INVALID_JSON") from error


def read_json(path):
    need(path.stat().st_size <= MAX_JSON, "JSON_LIMIT")
    return read_json_bytes(path.read_bytes())


def same(a, b):
    return json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)


def shape(obj, names, code):
    need(type(obj) is dict and set(obj) == set(names.split()), code)


def unhex(raw):
    need(isinstance(raw, str) and len(raw) <= 128 * 1024 and
         re.fullmatch(r"(?:[a-f0-9]{2})+", raw) is not None, "INVALID_BODY_HEX")
    return bytes.fromhex(raw)


def pinned_scope(path, pin, *, format_name=SCOPE):
    need(re.fullmatch(r"[a-f0-9]{64}", pin) is not None, "REQUIRE_EXTERNAL_SCOPE_PIN")
    data = path.read_bytes()
    need(digest(data) == pin, "SCOPE_DIGEST_MISMATCH")
    s = read_json_bytes(data)
    shape(s, "format study grammar semantics eligibility cost pins", "SCOPE_SHAPE")
    need(s["format"] == format_name and type(s["cost"]) is dict, "UNSUPPORTED_SCOPE")
    return s


@dataclass(frozen=True)
class Conclusion:
    kind: str
    reason: str
    lower_bound: int | None = None


@dataclass(frozen=True)
class Incumbent:
    admitted: bool
    member: str | None
    reason: str


def coverage_rows(expected, reported, *, allow_missing=False):
    """Match supplied rows to independently derived obligations."""
    ids = set()
    for key, _ in expected:
        need(type(key) is str and key not in ids, "DUPLICATE_DOMAIN_ID")
        ids.add(key)

    need(type(reported) is list and len(reported) <= len(expected), "COVERAGE_ROW_COUNT")
    records = {}
    for row in reported:
        shape(row, "id term witness", "COVERAGE_ROW_SHAPE")
        key = row["id"]
        need(type(key) is str and key in ids, "UNEXPECTED_CANDIDATE")
        need(key not in records, f"DUPLICATE_CANDIDATE {key}")
        need(row["witness"] is None or type(row["witness"]) is dict, "WITNESS_SHAPE")
        records[key] = row
    for key, term in expected:
        if key not in records:
            need(allow_missing, f"MISSING_CANDIDATE {key}")
        else:
            need(same(records[key]["term"], term), f"CANDIDATE_TERM_MISMATCH {key}")
    return records


def audit(scope_file, pin, certificate, domain):
    scope = pinned_scope(scope_file, pin)
    shape(certificate, "format scopeSha256 cost incumbent rows", "CERTIFICATE_SHAPE")
    need(certificate["format"] == CERT and certificate["scopeSha256"] == pin, "CERTIFICATE_SCOPE")
    need(same(scope["cost"], certificate["cost"]), "COST_MODEL_MISMATCH")
    expected = list(domain.obligations(scope))
    records = coverage_rows(expected, certificate["rows"])

    incumbent = certificate["incumbent"]
    shape(incumbent, "body cost witness", "INCUMBENT_SHAPE")
    raw = unhex(incumbent["body"])
    threshold = domain.body_cost(scope, raw)
    need(type(incumbent["cost"]) is int and incumbent["cost"] == threshold, "INCUMBENT_COST_MISMATCH")
    binding = domain.check_incumbent(scope, incumbent, raw)
    need(binding.member is None or binding.member in records, "INCUMBENT_OUTSIDE_DOMAIN")

    gaps = []
    counts = Counter()
    smallest_bound = None
    for key, term in expected:
        witness = records[key]["witness"]
        if witness is None:
            answer = Conclusion("unresolved", domain.missing_obligation(scope, key, term))
        else:
            answer = domain.check_witness(scope, key, term, witness, threshold)
        if answer.kind == "contradiction":
            raise Reject(f"CHEAPER_CANDIDATE {key}: {answer.reason}")
        if answer.kind == "bound":
            n = answer.lower_bound
            need(type(n) is int and n >= 0, "INVALID_COST_BOUND")
            smallest_bound = n if smallest_bound is None else min(n, smallest_bound)
            if n < threshold:
                answer = Conclusion("unresolved", answer.reason, n)
        elif answer.kind not in ("eliminated", "unresolved"):
            raise Reject("INVALID_WITNESS_DISPOSITION")
        if answer.kind == "unresolved":
            gaps.append({"id": key, "reason": answer.reason, "knownLowerBound": answer.lower_bound})
        counts[answer.kind] += 1

    if not binding.admitted:
        gaps.insert(0, {"id": "incumbent", "reason": binding.reason, "knownLowerBound": None})
    return {
        "status": "INCONCLUSIVE" if gaps else "VERIFIED",
        "scopeSha256": pin, "study": scope["study"], "cost": scope["cost"],
        "incumbent": {"sha256": digest(raw), "cost": threshold, "member": binding.member,
                      "admitted": binding.admitted, "binding": binding.reason},
        "coverage": {"obligations": len(expected), "counts": dict(counts),
                     "leastObservedCostBound": smallest_bound,
                     "unresolved": len(gaps), "firstUnresolved": gaps[:8]},
        "claim": None if gaps else (
            "minimum-within-pinned-domain" if binding.member else "no-cheaper-in-pinned-domain"),
    }


def run_cli(main):
    try:
        main()
    except Reject as error:
        print(json.dumps({"status": "REJECTED", "reason": str(error)}, indent=2))
        sys.exit(1)
