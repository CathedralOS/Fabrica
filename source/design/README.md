# Design & Verification (`source/design/`)

Use the [package](build.omg) for reusable checks and the tables below to find their inputs and tests.

| Door | Purpose | Modules |
| --- | --- | --- |
| [Assembly](assembly/README.md) | Multi-part assembly graphs, constraints, sockets, and OEM reference envelopes | `assembly.omg`, `constraints.omg`, `socket.omg`, `reference_spec.omg` |
| [`audit/`](audit/) | Hardware release audit gates & post-mesh bore/interference verification | `device_audit.omg`, `fit_verify.omg` |
| [`lint/`](lint/) | Visual smoothness, close/far-zoom z-fight, light-leak, and realism linters | `visual_lint.omg`, `scene_lint.omg`, `scene_interference.omg`, `zfight_lint.omg`, `light_leak_lint.omg`, `realism_lint.omg` |
| [Metrology](metrology/README.md) | Independent probes and export readback | [step reach](metrology/step_reach.omg), [verdict](metrology/verdict.omg), [opening](metrology/opening_gate.omg), [surface](metrology/stratified_probe.omg) |
| [Process](process/README.md) | Material intervals, wall sections, draft, pull obstruction and fastener limits | [Profiles](process/profile.omg), [surface](process/surface.omg) |
| [Qualification](qualification/README.md) | Bounded evidence records, signed samples and conservative verdicts | [evidence](qualification/evidence.omg) |
| [`tests/`](tests/) | Unit & integration tests registered in `build.omg` | `design_test.omg`, `device_audit_test.omg`, `scene_lint_test.omg`, `light_leak_lint_test.omg`, `realism_lint_test.omg` |
