#!/bin/sh
# The interpreter and inspection packages live outside the installed SDK.
set -eu
: "${OMEGA_REPO:?Set OMEGA_REPO to a local CathedralOS/Omega checkout}"
revision=1b1c89440bb0c5dfac4b47e430251fcb7057b60f
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
git -C "$OMEGA_REPO" archive "$revision" source/subsystems source/library source/foundation |
    tar -x -C "$stage"
mkdir "$stage/host"
cp source/platform/scenario-host/*.omg "$stage/host/"
OMEGA_LIBRARY_ROOT="$stage/source/library" "${OMEGA:-omega}" build \
    --target linux_x86_64 --build-dir "$stage/out" "$stage/host/build.omg"
mkdir -p build
cp "$stage/out/omega-program" build/scenario-host
