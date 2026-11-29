FROM rust:1.89.0-bookworm@sha256:948f9b08a66e7fe01b03a98ef1c7568292e07ec2e4fe90d88c07bb14563c84ff

RUN apt-get update \
  && apt-get install -y --no-install-recommends ghc=9.0.2-4 libghc-parallel-dev=3.2.2.0-4+b3 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /src
COPY . .
WORKDIR /src/checker/snocheck
RUN mkdir -p /tmp/ghc-output \
  && ghc -O2 -threaded -rtsopts -i./src -outputdir /tmp/ghc-output -o /usr/local/bin/snocheck src/Main.hs
