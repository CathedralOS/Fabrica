# Compare installed and regenerated files

Use this [headless tool](../../README.md) after regenerating a product in a
clean directory. Both trees should be stable for the duration of the check.
Only the installed tree is authoritative for which files a consumer ships.
The generator must independently reproduce every selected file.

```sh
omega build --offline --build-dir build/verify-files source/platform/headless/report/files/build.omg
build/verify-files/verify_files INSTALLED GENERATED [PREFIX [SUFFIX]]
```

Arguments are positional. For all files, omit both filters. For just a
suffix use an empty prefix, for example `verify_files assets output '' .step`.
The filters are literal, case-sensitive byte strings applied to regular file
basenames. Both filters must match. Every subdirectory is visited even if
its name does not match.

The two roots may have different layouts. A file can move between folders
without changing its identity. Duplicate selected basenames within either
root make the pairing ambiguous, even when the files have identical bytes.
An installed basename absent in the generated tree is missing. An unmatched
generated basename is extra. Paired files are read with independent short
read handling through EOF. The verifier compares bytes directly, including
NULs, whitespace and line endings. Pairs must have distinct filesystem identities.
The verifier checks POSIX device and inode or Windows volume and file ID. It
rejects self-comparisons, hard links to the same file and unavailable IDs.

The command prints diagnostics and a final `VERIFY_FILES equal=N PASS` or
`FAIL` line. Exit 0 requires a nonempty exact match, exit 1 indicates a
comparison or traversal failure, and exit 2 indicates invalid arguments.
`--help` prints usage and exits 0. A failed enumeration stops comparison.
Unreadable entries, symlinks and other special files under a root fail the
walk. Supply trusted, distinct roots. The tool cannot establish when the
files were produced or detect two trees copied from the same stale output.

## Limits

- Each root has space for 4,096 selected files and subdirectories combined
  and 1 MiB of full path bytes. Full paths are limited to 4,095 bytes.
  Capacity exhaustion fails the check.
- The catalog uses linear basename lookup, suitable for small production
  exports. Comparison uses two 32 KiB buffers, independent of file size.
- The hosted filesystem requires its general open authority. All files
  are opened read-only and the verifier creates no outputs. The program
  runs independently of the workbench, renderer and project sources.

## Verification

Run both sets from the Fabrica root. The policy tests run under Psi and as
native code. The directory tests need a hosted process for real filesystem
access. Their expected failures include a same-length byte change, missing
and extra files, duplicate basenames, an unavailable directory, a path alias and an empty
selection. The positive case pairs a nested file with a flat output while
filtering out unrelated files. Look for `VERIFY_FILES_TESTS PASS`.

```sh
tool=source/platform/headless/report/files
omega build --offline --build-dir build/verify-files --compare-tests --group VerifyFilesTests::run "$tool/build.omg"
omega build --offline --build-dir build/verify-files-tests "$tool/test_build.omg"
runner="$PWD/build/verify-files-tests/verify_files_tests"
(cd "$tool/examples" && "$runner")
```

| Module | Responsibility |
| --- | --- |
| [Build](build.omg) and [main](main.omg) | Hosted command, arguments and exit status |
| [Walk](walk.omg) and [catalog](catalog.omg) | Enumerate both roots without recursion by depth and index selected paths |
| [Verification](verify.omg) and [streams](stream.omg) | Compare the two sets and read each pair |
| [Tests](tests.omg), [hosted build](test_build.omg) and [examples](examples/) | Policy checks and filesystem cases |
