# Design & Verification (`source/design/`)

Diablo-style single-level map — **1 entry build file (`build.omg`) + 4 cohesive subdirectories** (zero loose implementation files at root):

| Door | Purpose | Modules |
| --- | --- | --- |
| [`assembly/`](assembly/) | Multi-part assembly graphs, constraints, sockets, and OEM reference envelopes | `assembly.omg`, `constraints.omg`, `socket.omg`, `reference_spec.omg` |
| [`audit/`](audit/) | Hardware release audit gates & post-mesh bore/interference verification | `device_audit.omg`, `fit_verify.omg` |
| [`lint/`](lint/) | Visual smoothness, close/far-zoom z-fight, light-leak, and realism linters | `visual_lint.omg`, `scene_lint.omg`, `scene_interference.omg`, `zfight_lint.omg`, `light_leak_lint.omg`, `realism_lint.omg` |
| [`tests/`](tests/) | Unit & integration tests registered in `build.omg` | `design_test.omg`, `device_audit_test.omg`, `scene_lint_test.omg`, `light_leak_lint_test.omg`, `realism_lint_test.omg` |
