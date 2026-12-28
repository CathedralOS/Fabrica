#!/bin/sh
# The interpreter and inspection packages live outside the installed SDK.
set -eu
: "${OMEGA_REPO:?Set OMEGA_REPO to a local CathedralOS/Omega checkout}"
revision="${OMEGA_REVISION:-b64fcd47727ac32b381ac0a75bba4c9d0eba0823}"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
git -C "$OMEGA_REPO" archive "$revision" source/subsystems source/library source/foundation |
    tar -x -C "$stage"
mkdir "$stage/host"
cp source/platform/scenario-host/*.omg "$stage/host/"
case "$(uname -s):$(uname -m)" in
    Darwin:arm64) default_target=macos_arm64 ;;
    Darwin:*) default_target=macos_x86_64 ;;
    *:aarch64|*:arm64) default_target=linux_arm64 ;;
    *) default_target=linux_x86_64 ;;
esac
OMEGA_LIBRARY_ROOT="$stage/source/library" "${OMEGA:-omega}" build \
    --target "${HOST_TARGET:-$default_target}" --build-dir "$stage/out" "$stage/host/build.omg"
mkdir -p build
rm -f build/scenario-host
cp "$stage/out/omega-program" build/scenario-host
