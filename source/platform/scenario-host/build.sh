#!/bin/sh
# The interpreter is a source package in Omega, outside the installed SDK.
set -eu
: "${OMEGA_REPO:?Set OMEGA_REPO to a local CathedralOS/Omega checkout}"
revision=6f4b3690761c21ce7b034daf53d7aab0c0a77e94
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
