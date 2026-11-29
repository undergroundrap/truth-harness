FROM truth-harness:lean-export-admission
USER root
RUN apt-get update \
  && apt-get install -y --no-install-recommends git \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir /proof-mathlib \
  && chown 1000:1000 /proof-mathlib
USER 1000:1000
WORKDIR /proof-mathlib
RUN git clone --depth 1 --branch v4.36.0 https://github.com/leanprover-community/mathlib4.git . \
  && test "$(git rev-parse HEAD)" = fc4f59e577feb1a4956671bc04ac18aaaf8cd842 \
  && lake exe cache get Mathlib/Analysis/Matrix/Normed.lean Mathlib/Analysis/Normed/Algebra/Spectrum.lean \
     Mathlib/Analysis/Complex/Polynomial/Basic.lean Mathlib/LinearAlgebra/Matrix/Charpoly/Eigs.lean \
     Mathlib/LinearAlgebra/Basis/VectorSpace.lean Mathlib/LinearAlgebra/Charpoly/ToMatrix.lean \
     Mathlib/LinearAlgebra/Matrix/Dual.lean Mathlib/LinearAlgebra/FiniteDimensional/Basic.lean
