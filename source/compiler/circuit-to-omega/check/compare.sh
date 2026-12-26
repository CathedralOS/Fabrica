#!/bin/sh
# Run from the checkout root. The compiler output stays out of the source tree.
set -eu
if [ "$#" -lt 1 ] || [ "$#" -gt 2 ]; then
    echo "usage: $0 CIRCUIT [ROM]" >&2
    exit 2
fi

: "${OMEGA:=omega}" "${FABRICA:=build/omega-program}"
here=$(dirname "$0")
work=$(mktemp -d "${TMPDIR:-/tmp}/fabrica-compare.XXXXXXXX")
trap 'rm -rf "$work"' EXIT

cp "$here/driver.omg" "$work/build.omg"
cp "$here/compare.omg" "$work/compare.omg"
mkdir -p "$work/source/distribution/cli"
cp source/distribution/cli/io.omg source/distribution/cli/output.omg "$work/source/distribution/cli/"
ln -s "$PWD/source/circuit" "$work/source/circuit"
ln -s "$PWD/source/simulation" "$work/source/simulation"
"$FABRICA" build "$1" > "$work/board.fabc"
"$FABRICA" omega "$1" > "$work/generated.omg"
"$OMEGA" build --target linux_x86_64 --build-dir "$work/out" "$work/build.omg"
shift
"$work/out/omega-program" "$work/board.fabc" "$@"
