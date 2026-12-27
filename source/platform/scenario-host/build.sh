#!/bin/sh
# The interpreter is a source package in Omega, outside the installed SDK.
set -eu
: "${OMEGA_REPO:?Set OMEGA_REPO to a local CathedralOS/Omega checkout}"
revision=cb4f63542dae5c8d5f4fb455b7a10c3f09143155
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
