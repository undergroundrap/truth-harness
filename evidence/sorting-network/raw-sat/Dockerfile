FROM truth-harness:sorting AS app
FROM truth-harness:lean-export-admission
COPY --from=app /usr/local/bin/node /usr/local/bin/node
COPY --from=app /workspace/tools /workspace/tools
COPY --from=app /workspace/evidence/sorting-network/raw-sat /workspace/evidence/sorting-network/raw-sat
COPY --from=app /workspace/docs/examples/lean-sorting-network /workspace/docs/examples/lean-sorting-network
COPY --from=app /workspace/evidence/sorting-network/normalized-sat /workspace/evidence/sorting-network/normalized-sat
COPY --from=app /workspace/evidence/sorting-network/output-sets /workspace/evidence/sorting-network/output-sets
COPY --from=app /workspace/evidence/sorting-network/ranked-suffixes /workspace/evidence/sorting-network/ranked-suffixes
COPY --from=app /workspace/evidence/sorting-network/frozen.json /workspace/evidence/sorting-network/frozen.json
WORKDIR /workspace
