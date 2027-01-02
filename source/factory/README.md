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

## Fit a control through a curved enclosure

A board-mounted control can have two different working planes. The electrical contact follows the board. The finger surface follows the housing. A good fit at the center says little about opposite edges of the key.

1. **Place the board.** Save the [datum frames](../design/assembly/mates.omg) and their units. Register the housing once from assembly features. Reserve some independent features for checking that registration. Keep witnesses tied to the original part and face when reporting in a drawing frame.
2. **Measure the installed opening.** After the housing cuts, [fit a ring](../geometry/reference/README.md#fit-a-circular-land) on uninterrupted material. Reject an incomplete fit and compare its peak and RMS residuals with the product's tolerances. A large residual can mean that the probes cross a bevel. Keep the bearing on the board datum and [project](../geometry/solid_kernel/ops/solid_sweep.omg) the crown and its cutters together. Supply the required stand-off separately.
3. **Check the finished parts.** At two opposite points on a flat portion of the cap, measure the height difference. Do the same on the rim with a second span. Compare the rises over equal distances. For spans `a` on the cap and `b` on the rim, the error in millimetres is `abs(capRise - rimRise * a / b)`. Repeat on the perpendicular axis. Also measure the absolute height and [swept clearance](../design/assembly/README.md). These catch a cap that has the right slope at the wrong height.
4. **Include the neighbors.** Verify [backing and empty space](../design/assembly/README.md#prism-occupancy) separately. A correct floor can have a thin lip above it. Recheck copper, locator tooling in the machining blank, [cable clearance](../design/assembly/README.md#cable-clearance) and motion after adding a support. A post can clear the board while blocking a cutter or a wire.
5. **Test a stale part.** Change the fixture pitch and fit the old cap without regenerating it. Record which axis fails. Rebuild from the new opening and repeat the same independent measurements. Compare [section profiles](../geometry/reference/README.md) and oblique views at a fixed scale. Leave physical reference accuracy unknown until independent measurements establish it.

## Investigate a misleading pass

| Observed problem | Independent measurement to keep |
| --- | --- |
| Two references pull a shared feature in opposite directions | [Compare the targets](../design/metrology/README.md#check-two-targets-before-fitting-a-shared-profile) in a common frame before any fit. Report the smallest possible error beside the original limits. |
| A rim is in the right place and looks soft | Check [signed rise on a fixed chord](../geometry/reference/README.md#local-curvature-at-a-fixed-scale) and the [strongest bend](../geometry/reference/README.md#locate-a-moving-ridge-or-hollow) separately. A displaced bend and a shallow bend need different corrections. |
| Both sides of a seam kink together | Record both [joint paths](../geometry/reference/joint.omg) in plan and elevation as well as the gap. Check the exported halves in assembly coordinates. |
| A cut near a moving control reveals an internal contact | Keep the [emitted triangle range](../rendering/studio/README.md#check-exposure-by-emitted-range) even when a fastener, board and shell share a selection ID. Check the resolved assembly with the moving part released and pressed. |
| A cropped section looks closed | Inspect [the full cut](../rendering/diagnostics/section.omg), including remote holes and foil rings. Count unpaired crossings and overlaps before cropping. |

Freeze a known bad model and its viewing conditions. Require the new
measurement to reject it for the observed reason. Sweep neighbouring
angles or stations, reserve some for independent review and compare
captures at the same scale. Report invalid coverage separately from zero
defects. Run these inspections offline, keeping runtime geometry and
the product-specific limits in the adapter.
