#!/bin/sh
# Builds dist/Altstar-<version>.zip: Altstar/ and the Companion/ stub that hands over old saves, ready for Interface/AddOns. From committed files only.
set -e
cd "$(dirname "$0")/.."
version=$(sed -n 's/^## Version: *//p' addon/Altstar/Altstar.toc | tr -d '\r')
tmp=$(mktemp -d)
git archive HEAD addon/Altstar addon/Companion | tar -x -C "$tmp"
rm -rf "$tmp/addon/Altstar/tests"
mkdir -p dist
rm -f "dist/Altstar-$version.zip"
(cd "$tmp/addon" && zip -q -r -X "$OLDPWD/dist/Altstar-$version.zip" Altstar Companion)
rm -rf "$tmp"
echo "dist/Altstar-$version.zip"
