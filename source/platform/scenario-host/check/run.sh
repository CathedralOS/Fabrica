#!/bin/sh
set -eu
fixtures=source/platform/scenario-host/check
counter=build/counter/verify/check.psi
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT

expect() {
    program=$1
    expected=$2
    pattern=$3
    shift 3
    status=0
    timeout 30 build/scenario-host "$@" < "$program" > "$stage/out" 2> "$stage/error" || status=$?
    if [ "$status" -ne "$expected" ] || [ -s "$stage/out" ]; then
        echo "Unexpected output or status $status for $program $* (expected $expected)" >&2
        cat "$stage/error" >&2
        exit 1
    fi
    if [ "$expected" -eq 0 ]; then
        test ! -s "$stage/error"
    elif [ "$(wc -l < "$stage/error")" -ne 1 ] || ! grep -Eq "$pattern" "$stage/error"; then
        echo "Unexpected diagnostic for $program $*" >&2
        cat "$stage/error" >&2
        exit 1
    fi
}

# Compare the live interpreter's failure location with the artifact itself.
reported_site() {
    sed -E 's/^.* at machine:([0-9]+) block:([0-9]+)$/machine=machine:\1 block=block:\2/' "$stage/error"
}

check_crash() {
    expect "$1" 6 "^guest crashed: $2 at machine:[1-9][0-9]* block:[1-9][0-9]*$"
    site=$(reported_site)
    "${OMEGA:-omega}" psi inspect --artifact "$1" > "$stage/inspection"
    grep -Eq "^terminator $site kind=Crash .*cause: $2" "$stage/inspection"
}

# Ask the host for a description of the exact bytes used by the CLI.
# Neither a successful guest return nor a guest trap can supply this text.
inspect_supplier() {
    artifact=$1
    provider=$2
    method=$3
    parameters=$4
    "${OMEGA:-omega}" psi inspect --artifact "$artifact" > "$stage/inspection"
    declaration=$(sed -n 's/^provider_export schema=\([^ ]*\) application=Scenario .*/\1/p' "$stage/inspection")
    test -n "$declaration"
    cat > "$stage/expected" <<EOF
exports 1
provider $provider
  source side_table::provider::$provider
  requirement $declaration
  application Scenario
  action Scenario::$method parameters=$parameters result=yes
EOF
    timeout 30 build/scenario-host --inspect < "$artifact" > "$stage/out" 2> "$stage/error"
    test ! -s "$stage/error"
    cmp "$stage/expected" "$stage/out"
}

inspect_supplier build/counter/component.psi ResetAtThreshold request_reset 2
inspect_supplier build/counter/disabled-component.psi Disabled request_reset 2
inspect_supplier build/handheld-scenario/component.psi InvertPicture react 1
# Check the Linux write error path with a valid component.
status=0
timeout 30 build/scenario-host --inspect < build/counter/component.psi > /dev/full 2> "$stage/error" || status=$?
test "$status" -eq 13
grep -qx 'could not write inspection report' "$stage/error"

# The disabled and rejected programs would trap if inspection ran them.
printf 'exports 0\n' > "$stage/expected"
for program in "$counter" build/counter/disabled.psi build/handheld-scenario/rejected.psi; do
    timeout 30 build/scenario-host --inspect < "$program" > "$stage/out" 2> "$stage/error"
    test ! -s "$stage/error"
    cmp "$stage/expected" "$stage/out"
done

expect "$counter" 0 ''
expect build/flashlight/verify/check.psi 0 ''
expect build/handheld-scenario/verify/check.psi 0 ''
# A supplier has a callable export but no program entry.
expect build/counter/component.psi 4 '^missing Linux x86-64 program entry$'
expect build/counter/disabled-component.psi 4 '^missing Linux x86-64 program entry$'
expect build/handheld-scenario/component.psi 4 '^missing Linux x86-64 program entry$'
check_crash build/handheld-scenario/rejected.psi Trap
expect "$counter" 0 '' --psi-work-budget 18446744073709551615
usage='^usage: scenario-host'
expect /dev/null 11 "$usage" --unknown
expect /dev/null 11 "$usage" --inspect extra
expect /dev/null 11 "$usage" --inspect --psi-work-budget 1
expect /dev/null 11 "$usage" --psi-work-budget 1 --inspect
expect /dev/null 11 "$usage" --psi-work-budget
expect /dev/null 11 "$usage" --psi-work-budget 10 extra
for bad in '' 0 0000 -1 1x 18446744073709551616 100000000000000000000; do
    expect /dev/null 11 "$usage" --psi-work-budget "$bad"
done
exhausted='^work budget exhausted: used [0-9]+, remaining [0-9]+, required [1-9][0-9]*, schedule [0-9]+, (operation|edge):[1-9][0-9]* at machine:[1-9][0-9]* block:[1-9][0-9]*$'
expect "$counter" 7 "$exhausted" --psi-work-budget 1
cp "$stage/error" "$stage/first"
expect "$counter" 7 "$exhausted" --psi-work-budget 1
cmp "$stage/first" "$stage/error"
# The alternate provider never pulses, so the unmodified verifier must trap.
check_crash build/counter/disabled.psi Trap
expect /dev/null 2 '^expected a readable Psi program'
expect /dev/null 2 '^expected a readable Psi program' --inspect
head -c 64 "$counter" > "$stage/truncated"
expect "$stage/truncated" 3 '^invalid or unsupported artifact'
expect "$stage/truncated" 3 '^invalid or unsupported artifact' --inspect
# Keep the complete program and damage the final byte of its saved artifact.
# A host that silently drops the optional proof ledger would run the program.
node - "$counter" "$stage/damaged" <<'JS'
const fs = require('node:fs');
const bytes = fs.readFileSync(process.argv[2]);
bytes[bytes.length - 1] ^= 1;
fs.writeFileSync(process.argv[3], bytes);
JS
expect "$stage/damaged" 3 '^invalid or unsupported artifact'
expect "$stage/damaged" 3 '^invalid or unsupported artifact' --inspect
head -c 1048576 /dev/zero > "$stage/full"
expect "$stage/full" 3 '^invalid or unsupported artifact'
printf x >> "$stage/full"
expect "$stage/full" 2 '^expected a readable Psi program'
expect "$stage/full" 2 '^expected a readable Psi program' --inspect

# Compile after building the host. The guest's attempt to exit successfully
# must be refused even though the native host itself has ProcessExit.
for guest in denied fault abort exhaust; do
    mkdir "$stage/$guest"
    cp "$fixtures/guest_build.omg" "$stage/$guest/build.omg"
    cp "$fixtures/$guest.omg" "$stage/$guest/main.omg"
    "${OMEGA:-omega}" --emit-psi "$stage/$guest.psi" "$stage/$guest/build.omg"
done
expect "$stage/denied.psi" 5 '^launch or synchronization refused'
check_crash "$stage/fault.psi" Trap
# The same trap built for Windows must stop before the first Linux frame.
"${OMEGA:-omega}" --target windows_x86_64 --emit-psi "$stage/windows.psi" "$stage/fault/build.omg"
expect "$stage/windows.psi" 4 '^missing Linux x86-64 program entry$'
check_crash "$stage/abort.psi" Abort
expect "$stage/exhaust.psi" 7 "$exhausted"
grep -q '^work budget exhausted: used 10000000, remaining 0, required 1,' "$stage/error"

# Check the charge on both sides of a control transfer without pinning the
# machine numbers or the compiler's choice of the first loop operation.
"${OMEGA:-omega}" psi inspect --artifact "$stage/exhaust.psi" > "$stage/inspection"
operation_seen=no
edge_seen=no
for units in 1 2 3 4 5 6 7 8; do
    expect "$stage/exhaust.psi" 7 "$exhausted" --psi-work-budget "$units"
    grep -q "^work budget exhausted: used $units, remaining 0, required 1," "$stage/error"
    site=$(reported_site)
    charge=$(sed -E 's/^.*, (operation|edge):([0-9]+) at .*$/\1:\2/' "$stage/error")
    case "$charge" in
        operation:*)
            grep -q "^operation $site id=$charge " "$stage/inspection"
            operation_seen=yes ;;
        edge:*)
            grep -Eq "^terminator $site .*EdgeId\(${charge#edge:}\)" "$stage/inspection"
            edge_seen=yes ;;
    esac
done
test "$operation_seen" = yes && test "$edge_seen" = yes || exit 1
echo "Native Psi host passed inspection, counter, handheld, flashlight, input, target, authority, crash site and budget checks"
