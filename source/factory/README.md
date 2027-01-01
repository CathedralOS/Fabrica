# Headless hardware factory

[Fabrica](../../README.md) · [Package](build.omg) · [Native tools](../platform/headless/README.md)

Use `fabrica_factory` from an Omega design or headless compiler. Keep part dimensions, bill of materials, process selection and acceptance limits in the product. Keep operations, geometry, evidence rules and formats here. The native host owns files and scratch storage. The runtime only needs the selected assets.

| Task | Entry |
| --- | --- |
| Define a contract, track inputs and compare candidates | [Core](core/) · [contract](core/contract.omg) · [provenance](core/provenance.omg) · [interfaces](core/pipeline_iface.omg) |
| Run geometry pipelines and evaluate a plan | [Pipelines](pipelines/) · [dispatcher](pipelines/pipeline_dispatch.omg) · [checked script](pipelines/checked_script.omg) · [evaluation](pipelines/contract_eval.omg) |
| Bind manufactured parts to checks, witnesses and trials | [Qualification](qualification/README.md) |
| Run comparisons on both Omega engines | [Tests](tests/) · [registered groups](build.omg) |

## Build a product adapter

1. Establish a coordinate frame, units and revision. Register [board](../pcb/README.md) and shell features against the same datums. Keep alignment inputs separate from checks of the result.
2. Label tools before [solid operations](../geometry/solid_kernel/README.md). Validate the finished shape and look for surviving cut faces. Measure size, contact and motion independently.
3. Declare [mechanical rules](../design/assembly/README.md), [process assumptions](../design/process/README.md) and [reference sections](../design/metrology/README.md). Record unresolved requirements even if no instrument is available.
4. Derive [manufacturing outputs](../manufacturing/README.md) and display assets from the same solid. Validate the exported files. Attach the actual bytes to the [manifest](qualification/manifest.omg) before recording a physical trial.
5. Keep result generation and authorization separate. A successful run with a failed requirement is useful evidence. A release decision also needs a complete required plan, a qualified process and physical signoff.

From the repository root, run `omega build --offline --compare-tests --group QualificationTests::run --group TrialTests::run --group SectionsTests::run source/factory/build.omg`. Use `omega build --offline --target wasm32_freestanding source/factory/build.omg` for a portability check.
