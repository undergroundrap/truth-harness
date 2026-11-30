#!/usr/bin/env python3
import argparse
import json
from pathlib import Path
from runpy import run_path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("graphs", type=Path)
    parser.add_argument("builder", type=Path)
    parser.add_argument("result", type=Path)
    args = parser.parse_args()
    local = Path(__file__).parent
    original = run_path(str(local / "verify-paired-edits.py"))
    digest, compact = original["digest"], original["compact"]
    extension_raw = (local / "donor-extension-plan.json").read_bytes()
    extension = json.loads(extension_raw)
    prior_raw = (local / "paired-run/replay.json").read_bytes()
    prior = json.loads(prior_raw)
    scope = json.loads((local / "paired-edit-scope.json").read_bytes())
    cases = scope["cases"]
    result = json.loads(args.result.read_bytes())
    assert digest(extension_raw) == result["planSha256"]
    assert digest(prior_raw) == extension["pairedReplaySha256"] == result["pairedReplaySha256"]
    assert digest(compact(cases)) == extension["pairedCasesSha256"] == result["pairedCasesSha256"]
    assert result["key"] == extension["key"]
    replay_plan = json.loads((local / "paired-edit-plan.json").read_bytes())
    pins = json.loads((local / replay_plan["seedReceipt"]).read_bytes())
    seeds, _ = original["seed_geometry"](args.graphs, args.builder, scope["seeds"], pins)
    edges = original["edited_geometry"](seeds, cases)
    paths = [local / f"paired-run/attempts/{i}/attempts.jsonl" for i in range(replay_plan["comparison"]["shards"])]
    attempts, inputs, _ = original["load_attempts"](paths, cases, edges, replay_plan["comparison"])
    assert inputs == prior["attempts"]["files"]
    targets = prior["followUp"]["unresolved"]
    assert [row["index"] for row in result["rows"]] == targets

    def kept(case):
        return [v for v in range(450) if v not in case["remove"]]

    def check(index, row, *, repair=False):
        edit, source = cases[index], cases[row["donor"]]
        assert (edit["seed"], edit["pair"]) == (source["seed"], source["pair"])
        donor = attempts[row["donor"], row["arm"]]
        assert donor["status"] == original["CHECKED"]
        projected = dict(zip(kept(source), donor["witness"], strict=True))
        keep = kept(edit)
        missing = {i for i, vertex in enumerate(keep) if vertex not in projected}
        released = missing.copy()
        if repair:
            for _ in range(extension["repair"]["radius"]):
                released |= {v for u, v in edges[index] if u in released} | {u for u, v in edges[index] if v in released}
            assert len(released) == row["neighborhoodVertices"]
            assert 1 <= row["nodes"] <= extension["repair"]["nodesPerDonor"]
        else:
            assert sorted(missing) == row["missing"]
        witness = row["witness"]
        original["check_witness"](edges[index], witness, "0123")
        assert all(witness[i] == projected[vertex] for i, vertex in enumerate(keep) if i not in released)
        return witness

    direct = {row["index"]: check(row["index"], row) for row in result["rows"] if row["status"] == "extended"}
    repairs = {}
    for sample in result["sample"]:
        winners = [row for row in sample["attempts"] if row["status"] == "repaired"]
        assert len(winners) == (sample["status"] == "repaired")
        if winners:
            assert sample["index"] not in direct and sample["index"] not in repairs
            repairs[sample["index"]] = check(sample["index"], winners[0], repair=True)
    assert list(direct) == result["extended"] and list(repairs) == result["repaired"]
    witnesses = direct | repairs
    assert [index for index in targets if index not in witnesses] == result["unresolved"]
    changed_rejected = False
    if witnesses:
        index, witness = next(iter(witnesses.items()))
        try:
            original["check_witness"](edges[index], witness[:-1] + witness[-2], "0123")
        except AssertionError as error:
            assert str(error) == "monochromatic edge"
            changed_rejected = True
        assert changed_rejected
    print(json.dumps({
        "status": "replayed", "key": result["key"], "receiptSha256": digest(args.result.read_bytes()),
        "direct": len(direct), "repaired": len(repairs), "checkedEdges": sum(len(edges[i]) for i in witnesses),
        "unresolved": len(result["unresolved"]), "changedColorRejected": changed_rejected
    }, indent=2))


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("This replay requires Python assertions")
    main()
