# Truth Harness

Local-first math verification for AI agents. Check a claim with a local verifier, inspect the evidence, and replay the result offline. The project focuses on helping agents build and check mathematical arguments for computer science.

## Docker-first quickstart (recommended)

Run from the repository root with Docker running in Linux-container mode. The first build needs internet access. The check and replay run offline, with the receipt in a temporary directory inside the container.

```sh
docker build --target dev -t truth-harness:quickstart .
docker run --pull=never --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --tmpfs /tmp:rw,nosuid,nodev,size=16m truth-harness:quickstart sh -ec 'node apps/cli/dist/index.js ask "compute (17^2 - 13^2) / 12" --out /tmp/receipt.json && node apps/cli/dist/index.js replay /tmp/receipt.json'
```

Look for `exact-computed`, the result `10`, and `PASS replay`. Replace the expression with your own exact-arithmetic claim to try the same loop.

## What you can check

- **Exact computation and counterexamples.** Replay arithmetic traces and certificates for supported problems such as shortest paths, assignment, and routing. [Results and evidence](docs/RESULTS.md)
- **Symbolic and constraint checks.** Run local SymPy, Maxima, Z3, and cvc5 checks in Docker. Receipts identify the backend and the scope of the result. [Docker workflow](docs/DOCKER.md)
- **Formal proofs.** The Lean pilot replays reviewed statements with Lean and NanoDa. The general Lean command reports compilation as `unverified`. [Lean proof lane](docs/LEAN_PROOF_LANE.md) · [Trust labels](docs/TRUST_LABELS.md)

## Explore the evidence

Start with [Ring with Vacancies](evidence/cyclic-order-routing/README.md) to see a cyclic-order invariant and a complete routing checker independently certify the same optimum. The packet gives the input, the argument, the offline replay command, and a control where the invariant gives a weaker bound.

The [coverage catalog](evidence/COVERAGE.md) lists checked problem types, known gaps, and the Ocean Bennett / Truth Harness solved-problem tally.

## Work with Truth Harness

- [Set up the MCP server for agents](docs/AGENT_SETUP.md).
- [Run the Docker checks or open the local web workbench](docs/DOCKER.md).
- [Explore the architecture and advanced workspace workflows](docs/RESEARCH_AND_ARCHITECTURE.md).
- [Contribute a verifier, benchmark, or replay](CONTRIBUTING.md).

## Project and license

Truth Harness by Ocean Bennett is licensed under [AGPL-3.0 with visible attribution](LICENSE).

Part of the project was developed during OpenAI Build Week. [Devpost submission](https://devpost.com/software/truth-harness)
