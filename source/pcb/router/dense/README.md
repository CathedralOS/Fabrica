# Routing a two-layer board

Start with a placed [Board](../../core/board.omg) with no tracks, routing vias or zones. Number every plated terminal. Set both layers explicitly and run placement DRC first. All geometry is in integer micrometres.

* Call [route](route.omg) or `avoid` with a list of [contact patches](../../cam/perimeter.omg) reserved for clamps or moving parts. The owner supplies a zero-initialized `Workspace` of about 36 MB, reused across offline jobs. Only the final board is needed at runtime.
* Set the grid step no larger than the trace width. Set spacing at least as large as the board minimum and set unplated hole clearance separately. A rectangular lattice can have up to 600,000 stations. The [grid](grid.omg) fails if the bounding box exceeds capacity. It stamps the board profile, holes, terminal clearance, switch openings, mechanical seats and new copper. A reserved patch blocks new tracks on one face and new through drills on both. Check pre-existing parts, lands, and drills independently.
* The [planner](plan.omg) connects terminals by an octile minimum spanning tree per net. It visits shorter links first. The [search](search.omg) uses a [bounded priority queue](queue.omg), eight directions and a layer change. An axial step costs 10, a diagonal 14. Bend and drill penalties use the same units. Each link has a visit budget. A missed link moves halfway toward the front before a fresh pass. The weighted heuristic and one predecessor per station and face trade optimality for speed.
* Only `SUCCESS` replaces the input board. Check the returned rule and connectivity reports, especially single-terminal nets. A miss does not prove that no route exists. `INPUT` covers nonempty copper, invalid placement or no pairs. `GRID` covers dimensions and rule settings. `UNREACHED` records a missed pair, `EXHAUSTED` a failed write, and `INVALID` failed post-route checks.

This is a single-width signal router. It does not solve plane design, return paths, current capacity, timing, differential constraints or impedance. Review the [fabrication artwork](../../cam/readback/README.md) and assembled clearances independently.

## Runtime replay

Use [packet.pack and packet.install](packet.omg) for single-width copper on an unchanged placement. The printable packet records grid pitch, board dimensions, widths, original terminal and net counts, then two stations per track and one per routing via. Its net indices refer to the original net table in its original order. Regenerate after any change to the placement. The header checks dimensions and counts only. Compare a full board export before and after replay to verify the result. Runtime decoding omits the grid and queue.

## Tests

From the Fabrica root, allow stack for the test workspace and run [DenseTests](route_test.omg).

```sh
ulimit -s 131072
omega build --offline --compare-tests --group DenseTests::run --psi-work-budget 1000000000 source/pcb/build.omg
```
