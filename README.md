<p align="center">
  <img src="apps/web/assets/icon-192.png" alt="Truth Harness icon" width="144" height="144">
</p>

<h1 align="center">Truth Harness</h1>

<p align="center">
  <strong>Local-first verified math for AI agents.</strong>
</p>

<p align="center">
  <a href="./LICENSE"><img alt="License: AGPL-3.0 plus visible attribution" src="https://img.shields.io/badge/license-AGPL--3.0%20%2B%20attribution-blue"></a>
  <a href="https://github.com/undergroundrap/truth-harness/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/undergroundrap/truth-harness/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Local-first" src="https://img.shields.io/badge/local--first-private%20workspace-6ee7b7">
  <img alt="Network" src="https://img.shields.io/badge/network-zero%20by%20default-9ca3af">
  <img alt="Trust" src="https://img.shields.io/badge/trust-replayable%20receipts-f5d06f">
  <img alt="Interfaces" src="https://img.shields.io/badge/interfaces-CLI%20%2B%20MCP-b5a7ff">
  <img alt="Runtime" src="https://img.shields.io/badge/runtime-Docker%20first-60a5fa">
  <img alt="TypeScript" src="https://img.shields.io/badge/types-TypeScript-3178c6">
</p>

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
- **Formal proofs.** Check a submitted Lean proof against a trusted statement and replay the accepted export with Lean and NanoDa. The compilation-only command reports `unverified`. [Lean proof lane](docs/LEAN_PROOF_LANE.md) · [Trust labels](docs/TRUST_LABELS.md)

## Explore the evidence

Start with [Ring with Vacancies](evidence/cyclic-order-routing/README.md) to see a cyclic-order invariant and a complete routing checker independently certify the same optimum. The packet gives the input, the argument, the offline replay command, and a control where the invariant gives a weaker bound.

The [canonical automata example](evidence/weighted-automata-wire/README.md) follows a concrete query and certificate into Lean and NanoDa, with source files, exact replay, and a changed-input control.

The [coverage catalog](evidence/COVERAGE.md) lists checked problem types, known gaps, and the Ocean Bennett / Truth Harness solved-problem tally.

## Work with Truth Harness

- [Set up the MCP server for agents](docs/AGENT_SETUP.md).
- [Run the Docker checks or open the local web workbench](docs/DOCKER.md).
- [Explore the architecture and advanced workspace workflows](docs/RESEARCH_AND_ARCHITECTURE.md).
- [Contribute a verifier, benchmark, or replay](CONTRIBUTING.md).

## Project and license

Truth Harness by Ocean Bennett is licensed under [AGPL-3.0 with visible attribution](LICENSE).

Part of the project was developed during OpenAI Build Week. [Devpost submission](https://devpost.com/software/truth-harness)
