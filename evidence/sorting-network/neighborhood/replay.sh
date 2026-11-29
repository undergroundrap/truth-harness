#!/bin/sh
set -eu

cd /inputs
echo 'c3ce8b2c8b805432f9b0f4c19af7a2486a2deb33b595bafb88e146fec49730a7  inputs.txt' | sha256sum -c --status
echo '1d415cade42b78e542b427e003b62d35ab414f69e0bf0dc7863b584b5dc0dc26  observed.jsonl' | sha256sum -c --status
timeout 900s sorting-neighborhood < inputs.txt > /tmp/observed.jsonl
cmp /tmp/observed.jsonl observed.jsonl
echo '{"status":"replayed","evaluations":506047500,"fullChecks":169,"candidateFound":false}'
