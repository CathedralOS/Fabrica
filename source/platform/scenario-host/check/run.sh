#!/bin/sh
set -eu
fixtures=source/platform/scenario-host/check
counter=build/counter/verify/check.psi
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT

expect() {
    status=0
    timeout 30 build/scenario-host < "$1" || status=$?
    if [ "$status" -ne "$2" ]; then
        echo "Host returned $status for $1, expected $2" >&2
        if [ "$1" = "$counter" ] && [ "$status" -eq 3 ]; then
            echo "Check the Psi producer version. The embedded interpreter requires format 329 (see wiki/design/scripting.md)." >&2
        fi
        exit 1
    fi
}

expect "$counter" 0
expect build/flashlight/verify/check.psi 0
# The alternate provider never pulses, so the unmodified verifier must trap.
expect build/counter/disabled.psi 6
expect /dev/null 2
head -c 64 "$counter" > "$stage/truncated"
expect "$stage/truncated" 3
head -c 1048576 /dev/zero > "$stage/full"
expect "$stage/full" 3
printf x >> "$stage/full"
expect "$stage/full" 2

# Compile after building the host. The guest's attempt to exit successfully
# must be refused even though the native host itself has ProcessExit.
for guest in denied fault exhaust; do
    mkdir "$stage/$guest"
    cp "$fixtures/guest_build.omg" "$stage/$guest/build.omg"
    cp "$fixtures/$guest.omg" "$stage/$guest/main.omg"
    "${OMEGA:-omega}" --emit-psi "$stage/$guest.psi" "$stage/$guest/build.omg"
done
expect "$stage/denied.psi" 5
expect "$stage/fault.psi" 6
expect "$stage/exhaust.psi" 7
echo "Native Psi host passed counter, flashlight, input, authority, trap and work limit checks"
