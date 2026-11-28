ARG LEAN_PILOT_BASE=truth-harness:lean-prefix-check
ARG DEPENDENCY_BASE=truth-harness:dev
FROM ${DEPENDENCY_BASE} AS dependencies
FROM ${LEAN_PILOT_BASE} AS weighted

COPY docs/examples/lean-weighted-check/WeightedModel.lean \
     docs/examples/lean-weighted-check/Challenge.lean \
     docs/examples/lean-weighted-check/Solution.lean \
     docs/examples/lean-weighted-check/DifferentStatement.lean \
     docs/examples/lean-weighted-check/lakefile.toml \
     tools/lean-weighted-check.mjs /opt/weighted-path-proof/
COPY docs/examples/lean-automata-cost-check/AutomataCostModel.lean \
     docs/examples/lean-automata-cost-check/Challenge.lean \
     docs/examples/lean-automata-cost-check/Solution.lean \
     docs/examples/lean-automata-cost-check/DifferentStatement.lean \
     docs/examples/lean-automata-cost-check/lakefile.toml \
     docs/examples/lean-weighted-check/WeightedModel.lean /opt/automata-cost-proof/
COPY docs/examples/lean-weighted-check/Solution.lean /opt/automata-cost-proof/WeightedSoundness.lean
COPY docs/examples/lean-assignment-check/AssignmentModel.lean \
     docs/examples/lean-assignment-check/Challenge.lean \
     docs/examples/lean-assignment-check/Solution.lean \
     docs/examples/lean-assignment-check/DifferentStatement.lean \
     docs/examples/lean-assignment-check/lakefile.toml /opt/assignment-proof/
COPY docs/examples/lean-assignment-infeasibility-check/Challenge.lean \
     docs/examples/lean-assignment-infeasibility-check/Solution.lean \
     docs/examples/lean-assignment-infeasibility-check/DifferentStatement.lean \
     docs/examples/lean-assignment-infeasibility-check/lakefile.toml \
     docs/examples/lean-assignment-check/AssignmentModel.lean /opt/assignment-infeasibility-proof/
ENV LEAN_NUM_THREADS=2
USER node
WORKDIR /opt/weighted-path-proof
ENTRYPOINT ["node", "/opt/weighted-path-proof/lean-weighted-check.mjs"]

FROM weighted AS automata-replay
COPY --from=dependencies /workspace/node_modules/zod /opt/automata-replay/node_modules/zod
COPY tools/automata-cost-replay.mjs tools/automata-cost-applicability.mjs \
     tools/weighted-path-certificate.mjs tools/pit-witness.mjs tools/unique-json.mjs /opt/automata-replay/
ENV TRUTH_HARNESS_AUTOMATA_REPLAY=1
WORKDIR /opt/automata-replay
ENTRYPOINT ["node", "/opt/automata-replay/automata-cost-replay.mjs", "--in-container"]

FROM weighted AS weighted-default
