FROM rust:1.89.0-bookworm@sha256:948f9b08a66e7fe01b03a98ef1c7568292e07ec2e4fe90d88c07bb14563c84ff AS source
WORKDIR /search
COPY two-replacements.cpp search-core.hpp ./

FROM source AS cached
RUN g++ -O3 -std=c++20 -Wall -Wextra -Werror -o /usr/local/bin/sorting-neighborhood two-replacements.cpp
USER 10001:10001

FROM source AS direct
RUN g++ -O3 -std=c++20 -DTH_DIRECT_SCREEN -Wall -Wextra -Werror -o /usr/local/bin/sorting-neighborhood two-replacements.cpp
USER 10001:10001
