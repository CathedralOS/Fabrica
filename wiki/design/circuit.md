# Circuit language, representations and wire format

[Home](../../README.md) · [Simulation](simulation.md) · [Workbench](workbench.md)

A circuit describes a digital machine. It determines what can change at an edge and what the next state means. A simulator chooses how to compute that result. A project author can inspect the circuit independently of either the editor or the simulator.

The implemented language supports [components and instances](components.md), [primitive operations and saved circuits](artifact.md). The sections below describe the longer-term design for parameters, additional timing models and editable projects.

## Authoring circuits

An [Omega project](../architecture/projects.md) can construct a circuit through libraries or import a textual hardware description. Support named components, explicitly sized ports, parameters, instances, wires, combinational expressions, registers, memories and clocked updates. Define bit ordering, signedness, extension, truncation, overflow and reset priority explicitly. The following is illustrative pseudocode. Concrete syntax is open.

```text
component Counter(width) {
    input clk   : Clock
    input reset : Bit
    input en    : Bit
    output q    : Bits(width)
    register count : Bits(width) = 0

    on rising(clk) {
        count.next = if reset then 0
                     else if en then wrapping_add(count, 1)
                     else count
    }
    connect q = count
}
```

Keep authoring in version-controlled source. A schematic projects the checked design. A move or zoom changes view state. Linking back to a generator must identify the selected instance. Validate each semantic change before replacing the last good circuit.

## Representation boundaries

```mermaid
flowchart LR
    T[Omega program or .fab] --> D[Authored design]
    C --> V[Schematic]
    V --> L[Layout and views]
    D --> E[Resolve, type, elaborate]
    E --> C[Checked circuit]
    C --> W[Portable file]
    W --> R[Read and verify]
    R --> A[Admit for target]
    C --> A
    A --> K[Reference simulator]
    A --> O[Omega simulation code]
    A --> H[SystemVerilog subset]
    K --> S[Session]
    O --> S
    S --> I[Instruments and replay]
    L --> I
```

| Object | Owns | Lifetime |
| --- | --- | --- |
| Design source | Definitions, parameter expressions, hierarchy, named ports, connections, editable logic | Reviewed and versioned |
| Layout | Coordinates, routes, collapsed groups, view overrides and appearance | Version separately from semantics |
| Checked circuit | Fully resolved widths, concrete instances, clock domains, initial state rules, memories, connections, external contracts | Immutable build product |
| Origin map | Relationships from authored nodes to instances and lowered signals | Tied to the exact build |
| Execution plan | Packed arrays, evaluation order, event queues, fused operations and probe locations | Rebuildable per target and settings |
| Run record | Circuit identity, external asset digests, initial conditions, timed input log, trace and optional checkpoints | Per run |

A parameterized generator might produce 128 cells from one declaration. Show all 128 in the elaborated view. Selecting cell 47 takes the author back to the generator or an explicit override. A drag must never silently expand a generator into 128 separate source declarations.

Keep authored identities, published circuit identities and execution slots distinct. Dense slots make evaluation fast. They can change at the next build. A probe must rebind by identity or report that its signal disappeared. Zooming changes the displayed hierarchy. It cannot change the circuit, its identity, or the current simulated time.

## Compiler pipeline

Each stage has a declared input and an output that carries the facts its consumers need. The optional [signal origins](components.md#signal-origins) map links a signal to its declaration and immediate instance. They cannot supply missing circuit behavior.

| Stage | Output | Example diagnostic |
| --- | --- | --- |
| Parse | Syntax with source spans and trivia | Missing pin declaration |
| Resolve | Names bound to components, pins and parameters | Unknown instance |
| Type | Widths, signedness and port directions, including parameter constraints | A connection needs an explicit conversion |
| Elaborate | Concrete instances, resolved parameter values and connections | A parameter produced a zero-width port |
| Check | Verified circuit and a separate diagnostic verdict | A combinational loop has no declared state boundary |
| Publish | Portable artifact and optional origin information | The requested format cannot encode a required feature |

Elaboration expands parameterized structure without erasing component identity. A backend may flatten the graph or fuse logic. Its execution plan owns the mapping from published identities to slots. A missing fact must be added to the stage that owns it and carried through the intervening representations.

## Portable artifact

The proposed format has a versioned envelope, required feature identifiers and a bounded section directory. The semantic sections describe types, instances, ports, operators, connections, clocks, memory shapes, initialization, external requirements and observable roots. Define canonical ordering, bit packing and byte order before freezing a version. Optional sections can carry names, provenance and visual hints.

The circuit identity covers semantic content. A ROM socket declares its electrical or digital interface and media constraints. A replaceable cartridge image is identified in the run record. A ROM constant wired into the circuit is semantic content. Changing the latter changes the circuit identity.

A receiver checks the following in order.

1. Bound all lengths, counts, products and offsets against input size and explicit resource limits. Reject forbidden overlap, duplicate required sections and missing required data.
2. Resolve typed references. Check the complete circuit invariants, including width, direction, driver and clock rules. A saved verdict alone proves nothing.
3. Admit the circuit against the selected executor's capabilities. Report unsupported features separately from invalid circuits.
4. Bind media and external requirements before starting the run. Allocate the execution plan within the host's budget.

A source build may hand over an already checked circuit in memory. Both routes must agree on legality and observable execution. Cross-check canonical encode, decode and re-encode, missing optional metadata, corrupt references, truncation, unknown required features and insufficient budgets.

## Backend choices

The reference simulator consumes the checked design. A later backend emits ordinary Omega code implementing the same edge transitions. Omega can compile that evaluator through Psi. The hardware representation retains simultaneous sampling, per-device state and signal identities, even if the generated program uses sequential instructions.

A SystemVerilog exporter consumes the circuit directly. It must explain any unsupported operation at its original location when that information is available. Export establishes a candidate RTL design. Physical placement, pin assignment, timing closure and equivalence on a particular FPGA require their own checks.
