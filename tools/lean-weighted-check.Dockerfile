ARG LEAN_PILOT_BASE=truth-harness:lean-prefix-check
FROM ${LEAN_PILOT_BASE}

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
ENV LEAN_NUM_THREADS=2
USER node
WORKDIR /opt/weighted-path-proof
ENTRYPOINT ["node", "/opt/weighted-path-proof/lean-weighted-check.mjs"]
