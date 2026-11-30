FROM rust:1.89.0-bookworm@sha256:948f9b08a66e7fe01b03a98ef1c7568292e07ec2e4fe90d88c07bb14563c84ff
WORKDIR /search
COPY neighborhood/search-core.hpp ./
COPY deep-neighborhood/extended-core.hpp deep-neighborhood/three.cpp deep-neighborhood/alternate.cpp deep-neighborhood/beam.cpp ./
RUN g++ -O3 -std=c++20 -Wall -Wextra -Werror -o /usr/local/bin/three-replacements three.cpp \
 && g++ -O3 -std=c++20 -Wall -Wextra -Werror -o /usr/local/bin/alternate-14 alternate.cpp \
 && g++ -O3 -std=c++20 -Wall -Wextra -Werror -o /usr/local/bin/repair-beam beam.cpp
USER 10001:10001
