#!/bin/sh
# The interpreter is a source package in Omega, outside the installed SDK.
set -eu
: "${OMEGA_REPO:?Set OMEGA_REPO to a local CathedralOS/Omega checkout}"
revision=39cc2cbf0df3f408fbf9e6613be200b1bdfa16ae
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
