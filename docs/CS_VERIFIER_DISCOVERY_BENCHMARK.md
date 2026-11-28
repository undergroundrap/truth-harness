# Blind CS verifier discovery

This paired benchmark asks which available checker applies to a problem
before an agent sees a certificate format. The five synthetic cases cover
unit and priced routing, a false assignment quote, finite automata, and a
negative-edge problem outside the available routing checkers' scope.

One arm sees the same mixed list of checker IDs as the control, plus their
short applicability descriptions. The control sees the names only. Neither
arm receives the answer, a case-specific recommendation, or a certificate
format at selection time. A nonpreferred route earns replay credit if the
benchmark has an exact, precommitted binding to the original question.
For example, unit edges can also use the priced distance checker at unit
price; a bare graph certificate does not verify an automata reduction.

## Freeze, select, then hand off

Build a trusted local image. Provisioning may require downloads; every
benchmark command runs offline. The following commands show a POSIX shell;
in PowerShell assign the image with `$IMAGE = docker image inspect
truth-harness:cs-verifier-discovery --format '{{.Id}}'`.

```sh
docker build --target dev -t truth-harness:cs-verifier-discovery .
IMAGE=$(docker image inspect truth-harness:cs-verifier-discovery --format '{{.Id}}')
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges "$IMAGE" node tools/cs-verifier-discovery.mjs plan "$IMAGE"
```

Keep the output verbatim as `plan.json` inside
`.truth-harness/cs-verifier-discovery/`. It freezes fixture and verifier
sources, dependency lock, image ID, prompts, and independent oracle
answers. Give only the text from each plan row's `prompt` to a fresh
agent, with one response, no tools, no retries, the same settings, and a
2,048-byte response cap in both arms. This is a collection protocol, not
an attestation that the agent had no other capabilities.

Store `decisions.json` with schema version
`truth-harness.cs-verifier-discovery-decisions.v0`, the exact
`plan_sha256`, and `bindings`. Each binding is
`{case_id, arm, prompt_sha256, raw}`; `raw` is the unchanged response
text or null for a missing response. Include one binding per planned row.
Freeze the decision file before giving any evidence prompts.

```sh
LOCAL="$PWD/.truth-harness/cs-verifier-discovery"
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --mount "type=bind,source=$LOCAL,target=/trial,readonly" "$IMAGE" node tools/cs-verifier-discovery.mjs handoff "$IMAGE" /trial/plan.json /trial/decisions.json
```

Keep its output verbatim as `handoffs.json`. Give only non-null `prompt`
values to fresh proof-writing agents under the same response rules. These
prompts bind the original input, frozen route, and frozen answer, with a
format only for the selected checker. No rerouting, correction, or retries.
In `submissions.json`, use schema version
`truth-harness.cs-verifier-discovery-submissions.v0`, the exact
`handoff_sha256`, and one binding per handoff row as
`{case_id, arm, handoff_id, evidence_prompt_sha256, raw}`. Keep the
generated `handoff_id` with the collected response, even when the same
prompt was sent in both arms. Do not send it to the agent. Rows with no
evidence prompt use a null prompt hash and normally a null response.
An unsolicited response is kept as `unrequested_submission` and earns
no replay credit. These bindings detect mismatched collector records;
they do not attest to the collector or prevent intentional relabeling.

## Replay and interpret

```sh
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --mount "type=bind,source=$LOCAL,target=/trial,readonly" "$IMAGE" node tools/cs-verifier-discovery.mjs score "$IMAGE" /trial/plan.json /trial/decisions.json /trial/handoffs.json /trial/submissions.json
```

Use the trusted original plan and handoff files, not copies delivered by
the agents, and the actual image ID from Docker. The in-container runner
compares inputs to its recomputed plan and handoffs but does not attest to
its own image ID or runtime flags. The judge never executes agent input
as code. An accepted replay is produced by running the existing checker
on the original case, not by matching a hash or trusting a verdict in
the reply. The process exits 2 on an invalid packet or tool failure;
wrong answers and absent certificates are scores, not process failures.

Compare answer accuracy, applicable vs. preferred checker selection,
exact scope matching, and real receipts that bind the original answer.
An unsupported case can earn answer and refusal credit without evidence.
An accepted receipt for a different answer is not counted as verification
of the submitted claim. The report is exact runtime evidence, not a
kernel-backed proof of the instance, translation, or agent. Keep the
trial records local; synthetic cases do not increment the public solved
catalog. Report tie results and failures without generalizing from five
paired cases.
