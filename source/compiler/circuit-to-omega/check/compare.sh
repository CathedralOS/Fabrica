#!/bin/sh
# Run from the checkout root. The compiler output stays out of the source tree.
set -eu
edges=2176
drive=true
if [ "${1:-}" = --unforced ]; then
    case ${2:-} in
        ''|0*|*[!0-9]*|???????????*)
            echo "--unforced expects a positive decimal edge count (up to 10 digits)" >&2
            exit 2
            ;;
    esac
    edges=$2
    drive=false
    shift 2
fi
if [ "$#" -lt 1 ] || [ "$#" -gt 2 ]; then
    echo "usage: $0 [--unforced COUNT] CIRCUIT [ROM]" >&2
    exit 2
fi

: "${OMEGA:=omega}" "${FABRICA:=build/omega-program}"
here=$(dirname "$0")
work=$(mktemp -d "${TMPDIR:-/tmp}/fabrica-compare.XXXXXXXX")
trap 'rm -rf "$work"' EXIT

cp "$here/driver.omg" "$work/build.omg"
cp "$here/compare.omg" "$work/compare.omg"
printf 'public const EDGES: u64 = %s;\npublic const DRIVE: bool8 = %s;\n' "$edges" "$drive" > "$work/settings.omg"
mkdir -p "$work/source/distribution/cli"
cp source/distribution/cli/io.omg source/distribution/cli/output.omg "$work/source/distribution/cli/"
ln -s "$PWD/source/circuit" "$work/source/circuit"
ln -s "$PWD/source/simulation" "$work/source/simulation"
"$FABRICA" build "$1" > "$work/board.fabc"
"$FABRICA" omega "$1" > "$work/generated.omg"
case "$(uname -s):$(uname -m)" in
    Darwin:arm64) default_target=macos_arm64 ;;
    Darwin:*) default_target=macos_x86_64 ;;
    *:aarch64|*:arm64) default_target=linux_arm64 ;;
    *) default_target=linux_x86_64 ;;
esac
"$OMEGA" build --target "${HOST_TARGET:-$default_target}" --build-dir "$work/out" "$work/build.omg"
shift
"$work/out/omega-program" "$work/board.fabc" "$@"
printf 'ok: initial state and %s edges agree\n' "$edges"
