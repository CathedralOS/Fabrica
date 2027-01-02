# Qualification evidence

[Design map](../README.md) · [Record API](evidence.omg) · [Verdicts](../metrology/verdict.omg) · [Examples and negative tests](../tests/qualification/evidence_test.omg)

Call `init` on a report for each candidate. Write one record per (part, feature, check code). A count of zero identifies the whole part only in the feature column. Give each row a stable machine-readable name, measurement source, unit, comparison direction and sampling count. The API accepts 512 checks and 1,024 signed deviation samples per evaluation. Caller-owned storage works without a heap. Use `locate` to attach one witness position in millimetres and its triangle indices to an existing check. Any duplicate identity, invalid number, conflicting positive result or overflow invalidates the evaluation. Negative findings are ordinary results.

| Check | Meaning |
| --- | --- |
| Exact | A closed calculation or exhaustive evaluation within the stated model |
| Sampled | A witness can disprove compliance. Passing samples leave the unsampled domain unknown. |
| Unverified | Missing evidence. Use `unknown` for an outstanding requirement. |
| Assumed input | A design hypothesis. Even an exact successful calculation leaves the overall report unknown. |

Use `can_review` on a metrology summary to check for failures or missing inputs before prototype review. `can_ship` is stricter and now rejects empty, degraded and sample-only evidence. Both evaluate only the supplied clauses. For mixed sources, inspect the report status and check coverage of the required plan. Never infer physical fit, electrical safety or process qualification from model checks alone.

Use `sample_axis` to retain the measured XYZ position and signed deviation in millimetres. Axis 1 measures section X, 2 measures section Y and 3 measures section Z. `sample` uses section Y. Report the location, direction and budget alongside any summary statistic.

By default section coordinates coincide with part coordinates. If a survey uses another frame, call `register_sections` before sampling. Supply the survey origin in the exported part and its three unit axes as a right-handed `Frame3`. Pass positions to `sample_axis` in survey coordinates. The report transforms each position into the part, keeping the signed deviation and original axis. The transform applies to all samples in that report. Scale, shear, reflection and registration after sampling invalidate the report. Supply `locate` witnesses directly in part coordinates. See [the JSON format](../../factory/qualification/README.md#machine-contracts).

- [Assembly](../assembly/README.md) defines contacts and checks motion between endpoints.
- [Process](../process/README.md) separates modeled dimensions from manufacturing assumptions.
- [Metrology](../metrology/README.md) compares registered sections with their masks and tolerances.
