#!/bin/sh
# Builds dist/Companion-<version>.zip: one folder, Companion/, ready for Interface/AddOns. From committed files only.
set -e
cd "$(dirname "$0")/.."
version=$(sed -n 's/^## Version: *//p' addon/Companion/Companion.toc | tr -d '\r')
tmp=$(mktemp -d)
git archive HEAD addon/Companion | tar -x -C "$tmp"
rm -rf "$tmp/addon/Companion/tests"
mkdir -p dist
rm -f "dist/Companion-$version.zip"
(cd "$tmp/addon" && zip -q -r -X "$OLDPWD/dist/Companion-$version.zip" Companion)
rm -rf "$tmp"
echo "dist/Companion-$version.zip"
