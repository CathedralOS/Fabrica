# Qualification artifacts

[Factory](../README.md) · [Evidence API](../../design/qualification/README.md) · [File tests](../tests/qualification_test.omg) · [Trial tests](../tests/trial_test.omg) · [Plot tests](../tests/sections_test.omg)

| Operation | API | Failure |
| --- | --- | --- |
| Check exported bytes against later readback | [receipts](receipts.omg) · `start`, `record`, `verify`, `complete` | Reject duplicates, omissions, unexpected files or changed bytes |
| Index solids and files | [manifest](manifest.omg) · `start`, `add`, `attach`, `finish` | False or zero length |
| Serialize checks and signed measurements | [report](report.omg) · `fingerprint`, `json` | Zero length |
| Write centroid and positive-area pull diagnostics | [draw](draw.omg) · `emit`, `shadows` | Zero length on missing bins, incomplete pairs or stale face count |
| Plot observed sections | [sections](sections.omg) · `render` | Zero length |
| Register a physical acceptance plan | [trial](trial.omg) · `init`, `require_reading`, `template`, `inspect`, `copy_donor` | False or zero length |

Use one caller-owned buffer per artifact. Keep the manifest buffer unchanged until the report and trial sheet are complete. Discard all output on failure. These modules do no file I/O.

Check [report capacity](../../design/qualification/README.md) before adding a trial. Each rule consumes a check even when the sheet is absent. If the batch exceeds the remaining rows, `inspect` marks the report invalid before adding any of them. JSON and section plots reject invalid reports. Output capacity is independent of row capacity and varies with tokens, witnesses and sections. A zero-length result must never replace an artifact.

## Checking a batch

Start one `Book` per writer before emitting the first part. Each successful write records its exact path and payload with SHA-256. The headless [STL](../../platform/headless/solid/solid_arena.omg) and [STEP](../../platform/headless/solid/faceted_step.omg) writers can record up to 64 outputs each. Recording is off for a zeroed book. After the last part, read each expected file in any order, call `verify` once with its full path and bytes and require `complete`. Record nothing after the first verification. Start again for a fresh build. A failed read or write invalidates the build. This checks identity of the delivered bytes. Test geometry, format and assembly separately.

## Machine contracts

`fabrica.features.1` carries a product plan token, ordered parts with binary STL hashes and optional additional files. Bump the plan token for changed requirements. Use ascending positive part IDs for `add`, then ascending positive artifact IDs for `attach`. Filename tokens are basenames. Use unique filenames in one candidate. Preserve the exporter’s triangle order. Each range starts at a zero-based triangle and spans the given count. Role zero denotes the unlabelled base. The last column requests a crease at an identity change. Count and byte length are checked here. Geometry and triangle parity are the exporter’s responsibility. An attachment can represent board data or a drawing without a triangle index.

`fabrica.qualification.1` stores SHA-256 of the exact manifest including its final LF. Check each linked file against its own hash. Each check has a stable part, feature and code, a name, source, unit, comparison, threshold, observed value and number of observations. `null` means no observation. A spatial witness gives millimetres and zero-based face indices in the corresponding solid. Results compare full-precision values before rounding to at most four decimal places in the mantissa. Nonzero magnitudes below 0.01 use a power of ten so they remain visible. The `assumed` count overlaps result categories. A row marked `pass` holds within its stated model. Passing samples stay `sampled`. Unknowns and assumptions block a positive overall verdict. The verdict covers only submitted rows. Validate required identities independently.

The `points` table and its `columns` describe signed sections. With any points present, `section_frame.origin_mm` gives the survey origin in exported part coordinates. The three vectors in `section_frame.axes_in_part` are the directions of survey X, Y and Z in that order. Section axes are numbered from 1 in the point table. Earlier reports without this field use the identity frame. Positions already refer to the exported part.

To recover the reference position subtract `signed_mm * axes_in_part[axis - 1]` from a point. To recover the local survey coordinate along a given axis take the dot product of that unit vector with the point minus `origin_mm`. Fractional direction cosines use up to twelve decimal places. SVGs project part positions onto XZ with +Z down and label the section axes separately. The plot leaves unobserved regions blank. Keep all claimed error bounds local to the measured sections.

## Physical observations

Create a plan with up to 64 unique rules. A sheet is at most 8,192 bytes. Reserve one additional input byte to detect truncation. Generate `FABTRIAL1` against the manifest digest. Record a donor or article token of 1–48 ASCII characters starting with a letter or digit and continuing with letters, digits, dots, hyphens or underscores. Preserve the exact rows, order, limits, spaces and LF endings. Replace both question marks on each row with an unsigned integer reading and its absolute uncertainty in micrometres. Use positive uncertainty for dimensions and zero for Boolean flags. Avoid leading zeroes.

Call `inspect` with an empty slice to record all physical requirements as unknown. A partial, malformed or stale nonempty sheet fails before publishing readings. For a valid trial, preserve the original sheet and calibration log. The report gives the adverse bound. An interval crossing a limit is unresolved, one entirely outside fails, and one inside is sampled. The digest identifies the declared candidate. It cannot authenticate a measurement or establish repeatability.

## Locate trapped tool faces

Pass the [straight-pull survey](../../design/process/README.md) and its feature bins to [draw.emit](draw.omg) with the part ID and verified binary STL. Preserve triangle order. A nonzero length yields one `draw-1` JSON object. Compare `stl_sha256` to the part receipt before using any triangle index. The reporter checks the declared and encoded triangle counts and rejects missing bins or truncated output. The caller must establish that the survey and the STL use the same geometry.

The top-level counts include every triangle. `features` contains the nonempty bins in ascending ID order. When `blocked` is positive, inspect `face`, `role`, `point_mm` and the opposing `blocker`, `blocker_id` and `blocker_role`. Other rows have no witness. Parallel and uncertain regions still need inspection. Keep these diagnostic files alongside the qualification report.

Use [draw.shadows](draw.omg) for a companion `shadow-1` report from [shadow.inspect](../../design/process/shadow.omg). Supply the exact same part and binary STL, the survey and its complete retained witness buffer in original order. The writer checks face indices, the total and missed projected areas, witness coverage and destination capacity. Require a nonzero length. A valid file describes measurements, including unresolved regions. It grants no tooling clearance.

Each array in `rows` follows `columns`. Join `exit_face` and `entry_face` against the feature ranges for the same STL digest. Sort by `radius_mm` to find an interior disk, or by `area_mm2` for a broad pair. Inspect both along the normalized `axis`. The entry can lie behind an earlier obstruction. A third material span contributes additional pairs. Consult the [measurement limits](../../design/process/README.md#positive-area-obstructions) before comparing revisions. Reported coordinates are rounded. For tiny patches reproduce from the mesh and face indices.
