#!/bin/sh
set -eu

cd /inputs
echo '302eb3286ec581f4974fcfdf2e7fc434d22022e280134f9ef14cbaf011d5dfa6  proof.bin.gz' | sha256sum -c --status
gzip -dc proof.bin.gz > /tmp/proof.bin
cd /tmp
echo 'dac857a2615ef1339bc0561de1a0074c95d2b341109d08a0ee8a9460aa87fec2  proof.bin' | sha256sum -c --status
[ "$(wc -c < proof.bin)" -eq 1535264 ]

positive=$(timeout 60s snocheck -v proof.bin +RTS -N2)
[ "$positive" = 'Just (9,25)' ]

# The checked input digest fixes the root bound byte at this offset.
cp proof.bin raised-bound.bin
printf '\032' | dd of=raised-bound.bin bs=1 seek=1534694 count=1 conv=notrunc status=none
negative=$(timeout 60s snocheck -v raised-bound.bin +RTS -N2)
[ "$negative" = 'Nothing' ]

printf '{"status":"replayed","checker":"isabelle-extracted-snocheck","wires":9,"lowerBound":25,"raisedBound26":"rejected"}\n'
