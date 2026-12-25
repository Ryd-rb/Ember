# Ember GPU simulation design

GPU player | Ember baseline `cf9f215` | Original Trame baseline `45f93d298d19da2d791d1561b368db4a3932c423`

## Decision and scope

Make the GPU the sole authority for the playable world, from seeded creation through the last tick. Keep the CPU as a platform host. Ship one simulation path. Retain the old revision as a compatibility reference and small independent test oracles outside the player. There is no CPU physics fallback, CPU replay on a missed deadline, permanent split between physics and strategy, or round trip through host terrain to draw a frame.

[The default player](main.trame) runs the closed Vulkan compute and graphics graph. There is no host simulation entry. The previous CPU program is available at [the Channel revision](https://github.com/Ryd-rb/Ember/tree/7ad1a2d183fc8d2710f12e8b8cb8020572dfeb4f). [The verification record](GPU-VERIFICATION.md) lists the compiler pin, checks, measurements and rollback instructions.

The baseline and design alternatives below record the migration plan. The implementation uses one ordered queue, a rotating 81,920-tile budget, up to 1,024 ordered updates and four parallel movement rounds. It reserves movement paths with deterministic integer priorities, then combines disjoint byte changes by atomic XOR. Rule 14 also accepts pressure transfers through a continuous water column in a single proposal snapshot. Only the source and outlet of that pressure impulse move. Connected pressure, heat, support, organisms, the economy, controls and rendering consume the resident state. Test-only entry points are not alternative players.

## Owner amendments of 23 December 2026

* The normal simulation target is 60 ticks/s. Quarter speed runs at 15 ticks/s. Preserve individual tick rules and all existing tick-count expectations. At the same number of ticks per year, a year now takes twice as long in real time. The 120 Hz packet replay remains available for compatibility checks.
* Underground support can come from an indestructible background. Generate only common solid rock. The player can remove foreground cells, expose the backing and continue using the cleared space. A complete aligned 4×4 block of foreground rock or soil in a backed tile provides a fixed contact. Retain the original connected support search, movement checks, saturation handling and buoyancy elsewhere. A small isolated fragment can still fall.
* Keep the original scale per tick, frame-time limits, useful progress, correctness and publication conditions. Report the original 629,145,600 positions/s comparison as well as the rate implied by the new clock.

| Owner | Responsibilities |
|---|---|
| CPU host | Win32, XInput, monotonic elapsed time, raw input packets, font resources, device selection, resource creation, graph recording, submission, presentation, diagnostics, optional user-initiated local reports and process lifecycle |
| GPU | Seed expansion, generation, clocks, input interpretation, brush edits, powers, all world and agent rules, RNG, camera, follow, menu state, UI layout and draw arguments, rendering |
| Host-visible outputs | Versioned completion and fault records, quit and idle requests, delayed counters, explicitly requested check results. No gameplay decision depends on readback timing. |

Host scheduling may change latency. Under identical submitted input packets, completion order of GPU workgroups, rendering frequency between ticks, telemetry and device speed must not decide game outcomes. Preserve current no-save semantics. A device loss ends the live world with an explicit error. Do not invent a save format as a dependency.

## Baseline and acceptance

The original [program](https://github.com/Ryd-rb/Ember/blob/4add8a3cecd0c629e8f70b22865b773b0d3f3c21/main.trame) linked 31 kernels and a graphics module. [Tick](hands.trame) calls weather, settlements and other living systems on fresh worlds, then matter, seepage, pressure, eligible collapse and post-flow movement. Preserve the actual guards and order at the selected implementation base. [Matter](matter.trame) visits a tick-permuted set of awake tiles in place. Four byte cells share a word. Movement flags prevent duplicate updates. A change can affect later reads during the same sweep. [Planet](planet.trame) wakes overlapping tiles and initializes activity flags lazily. [Build and verification](README.trame) pins Trame and records scenario outputs.

The original Trame files `bootstrap/surface/src/vulkan/{mod,memory,commands,pipeline,descriptors,device}.rs` implement a graphics path with per-slot uploads. Inspect the chosen upstream again before extending it. Reuse any compute support already landed. Keep gameplay in Ember Trame sources and generic services in Trame. No game-specific Rust solver.

| Quantity | Current or proposed meaning |
|---|---|
| 8,192² cells | 67,108,864 positions, 1,048,576 logical 8×8 tiles |
| 8,192 tiles per tick | Original CPU primary sweep ceiling, 524,288 positions. Secondary work is extra. |
| 60 Hz | 16.667 ms per tick including drawing and host overhead at 60 frames/s |
| First scale gate | 81,920 distinct eligible tiles serviced per tick under sustained demand, 5,242,880 positions per tick or 314,572,800/s at 60 Hz |
| Stretch experiment | One billion positions/s with full rules. Whole-world 120 Hz would require 8.05 billion/s. Neither is promised. |

Release gate on the local Radeon 890M at 1920×1080 with rendering enabled, normal speed, no profiling layers in timed runs. Sustain 60 completed simulation ticks/s within 1% over each 60 s dense run, meet the first scale gate when demand exists, p95 GPU frame time ≤16.67 ms and p99 ≤25 ms. Require no lost simulation time from catch-up clamping in steady scripted runs. Measure pacing and presentation separately. Report worst run. Also require faster completion of the same physical tasks than the fastest correct CPU configuration at the same clock, including measured results at equal budgets. If the CPU already meets the goal or GPU throughput fails to improve useful outcomes, report that before retiring the reference.

Count each serviced tile once per tick. Report occupied movable candidates, attempted and accepted moves, displacement, reactions, resolved pressure requests, overdue age by queue, outstanding work and time to settle separately. Never count halo loads, retries, dummy cells, repeated subpasses or padding as new throughput. A continuously fed workload must replace consumed matter through explicit sources and sinks with a ledger. A static scan cannot satisfy the gate.

## Behavioral contract

Freeze inputs, seeds, initial states, scenario events and expected properties before changing the algorithm. Classify each old check in [checks](checks.trame), [water checks](waterChecks.trame), [commerce checks](commerceChecks.trame), [laws](laws.trame) and [scenarios](scenarios.trame). Record old and new results side by side.

1. Preserve exact packing, coordinates, radial compass, integer overflow and signed shifts, seed parsing, input mapping, time accumulation, costs, stock accounting, construction ownership and other unchanged rules. Preserve seeded starting worlds by retaining dependency order during generation. New rift planets use an explicit generation choice with their own relief function, the same subsequent simulation and separate conservation checks. Compare named state fields and continuation.
2. Version the new simultaneous movement semantics. A serial vacancy can propagate through many cells in one CPU sweep. Snapshot movement changes that propagation. Require explicit review of observable differences in pile formation, draining, jet height, travel, survival and settlement outcomes. Freeze tolerances from baseline experiments before tuning. Do not silently regenerate expected values. Escalate a required gameplay change with a minimal counterexample.
3. For the new version, identical seed, rule version, budgets and input stream must yield identical canonical state across repeat runs, dispatch shapes and supported devices. Include sleeping state, delayed work, free slots, timers, RNG and subsequent decisions. Exclude presentation, scratch, timestamps and diagnostics. Verify on available hardware and list unverified devices.
4. One logical turn per eligible particle per tick. A single accelerated move may span several cells. Preserve explicit later pressure and collapse rules. Never delete or duplicate displaced matter, undergrowth, inventory or event effects. Track material conversions and external sources and sinks by cause. Account for water stored as vapor, ice, pore moisture and regional reservoirs in the game's own units.

## Runtime and compiler

Extend the Trame source schema with versioned compute entries, declared local sizes, storage access modes, workgroup memory, integer atomics, uniform barriers, bounded direct and indirect dispatch, persistent buffers and graph dependencies. Provide a migration path for current programs. Specify entry layouts, integer semantics, device requirements and binding lifetimes in generated reflection. Reject illegal stage use, divergent barrier sites, unbounded indirect arguments and incompatible aliasing. Validate generated SPIR-V and negative compiler cases. Test generic kernels for scan, contended minimum, scatter, zero work and storage visibility before porting Ember.

Start with one graphics and compute capable Vulkan queue, prebuilt pipelines, reusable command buffers and a bounded frame ring. Query device limits, storage ranges, heap budget, descriptor counts, workgroup dimensions, shared memory, indirect group limits, synchronization support and timestamp capability. Use 32-bit integer storage and atomics as the baseline. Optional narrower loads or subgroup paths must produce the same results. Split oversized bindings and dispatches with explicit base indices. Emit a clear unsupported-device diagnostic before entering play.

Record a static graph with GPU-written counts and bounded indirect dispatches. For variable loops use a finite sequence of dispatch slots gated by remaining work, or resume a suspended phase on the next submission. Only the GPU advances the phase cursor. Keep partial ticks invisible to gameplay observers. For long initialization or suspended ticks, retain the last complete presentation or show a progress view independent of partially written world data. Bound command duration on Windows. Do not change watchdog settings.

| Producer → consumer | Required dependency |
|---|---|
| Mapped packet → compute | Wait for slot retirement before reuse, flush noncoherent writes, submit after host writes |
| Transfer fill → compute | Transfer write to shader read/write |
| Compute → compute | Shader write to consuming shader read/write, order readers before destructive reuse |
| Compute → indirect arguments | Shader write to draw-indirect stage with indirect-command read access, plus shader visibility for lists |
| Compute → graphics | Shader write to actual vertex/fragment storage readers and indirect arguments |
| Graphics → next mutation | Finish every shared buffer reader before subsequent writes, including across frame slots |
| Diagnostics → host | Copy bounded result to retired staging slot, establish host visibility, wait for completion and invalidate noncoherent ranges |

Implement dependencies with Vulkan synchronization2 or equivalent supported barriers. Workgroup barriers cannot synchronize independent groups. Do not spin on another workgroup. Enforce all dependencies even on integrated memory. Start with ordered access to one world. Overlap rendering only after proving disjoint generations or immutable snapshots. Follow the [Khronos synchronization examples](https://docs.vulkan.org/guide/latest/synchronization_examples.html) and [dispatch specification](https://docs.vulkan.org/spec/latest/chapters/dispatch.html).

## State, memory and scheduling

Keep the logical 8×8 tile and existing byte encoding. Start with 16 words per tile and a single canonical copy. Read it throughout intent generation. Only a designated word owner packs all accepted byte changes after readers finish. Preserve special encodings, water cover and submerged supports. Keep heat, wet overlays, momentum, pressure, topology, activity and entity records separate. Use stable IDs and generations for recycled objects. Allocate from deterministic ranked free lists. No per-tick host allocations.

| Allocation | Initial sizing |
|---|---:|
| Terrain | 64 MiB |
| Existing cells allocation including overlay and auxiliary words | 76 MiB plus 64 bytes total, including terrain |
| Existing state and queue | 2 MiB and about 18.76 MiB, inventory before redesign |
| Two activity bitmaps | 256 KiB combined plus summaries |
| Full tile-ID work list | 4 MiB at 32 bits per tile |
| Example 16-byte proposal per budgeted position | 80 MiB at first scale gate |
| Example one 32-bit claim per world cell | 256 MiB |

These are sizing examples, not an allocation recommendation. Budget proposal payloads, touched lists, multi-resource claims, event scans, snapshots, renderer and peak initialization separately. Produce a lifetime diagram and measured peak before locking layouts. Reuse scratch only after the last consumer. Compare dense claim arrays with claims paged by touched tiles. For sparse claims, enumerate and deduplicate all touched pages before arbitration, assign page offsets by stable scan and initialize only those pages. Preflight capacity. Avoid clearing the planet every tick. At 32 effective bytes per position the scale gate costs about 20.1 GB/s before rendering. Measure traffic if hardware counters are available.

Maintain current and next bitmaps, plus independent queues for timed reactions, heat, seepage, pressure, supports and actors. Compact nonempty words with popcount, exclusive scan and stable scatter. Use a deterministic rotating tile cursor for fairness under saturation. Select the first budgeted IDs in cyclic order, advance past the last selected ID, carry all remaining bits and OR changed neighborhoods into next. Full saturation at the proposed budget should cover the map within 13 ticks when every tile is continuously eligible. Verify wrap, reactivation and no lost wakes. Wake both ends of a transfer, affected neighboring tiles, dependent remote features and timers. A sleeping tile can receive a write.

Benchmark one logical tile per workgroup against clustered 16×16 and 32×32 regions with 64, 128 or 256 lanes where supported. One lane may handle several positions. Preserve the same selected logical tiles and priority keys. Cache a one-cell halo for common local rules and read longer paths from immutable global state. Large regions must not inflate active counts. A dense traversal may replace compaction only if it processes the identical logical selection. Never tune simulation budgets from frame time.

## Frame and tick graph

A sequence-numbered packet carries raw controls, elapsed microseconds, focus and viewport changes. Consume once. Preserve [hands](hands.trame) interaction before simulation, including paused menus, brush sampling per step and tracking afterward. Clamp elapsed time to 0–50,000 µs, accumulate at 60 or 15 units per µs (120 or 30 only for the historical packet checks), spend 1,000,000 per tick, run at most five due steps and cap carried units at 1,000,000. Count discarded time. Retain the current packet across a suspended step. Apply backpressure before overwriting an unconsumed packet. Never replay a click.

| Stage | Reads and writes |
|---|---|
| Boot or reset | Drain prior generation, increment world generation, clear owned buffers, generate terrain, minerals, pockets, atmosphere, life and settlements, initialize queues and publish ready |
| Interact | Ordered controls, menus, pause, powers, follow, edits and due-count generation |
| Each due step | Brush marks, eligible climate, plants, society, underground, realms and trade in source order |
| Matter | Select tiles, process residual heat and contact reactions, resolve movement, update side effects |
| Hydrology | Drain seepage work, then pressure and jets, then eligible structural changes |
| Finish | Post-flow actors and swimmers, records and events, swap queues, increment tick and animation exactly once |
| Present | Follow projection, compose shapes and draw counts, existing optics passes in order, compact status and telemetry |

Keep small order-dependent loops as single-invocation bounded GPU kernels initially. Split large loops into staged scans and parallel maps. A single thread iterating the entire world is unacceptable. For generation, partition coordinate-pure work by tile, preserve serial random draws via ordered generation of decisions and resolve overlapping stamps in original order. Test regeneration after reset with outstanding delayed work. Version every command and reject stale generations.

## Conflict protocol

Start with a global deterministic implementation. Optimize local-only transactions after proving the optimized outcome identical across tile edges. Do not write live terrain while other groups read it.

1. For each stage read one immutable logical snapshot. Generate at most one chosen proposal per eligible source per round. Derive a stable unique token from rule class and canonical source ID, with tick-seeded permutation within class. Use separate stages or ranked dense IDs when a 32-bit key cannot represent the domain. Reserve an explicit empty sentinel. A random hash alone cannot break ties.
2. Materialize all payloads before writes. A transaction lists every exclusively modified resource, including source, destination, displaced occupant, overlay slots, inventory and unique side effects. Collapse duplicate resource IDs. Snapshot reads may be stale by design only for explicitly simultaneous rules. Reserve traversed cells and connectivity witnesses when their continued occupancy is essential, or isolate those operations in ordered subphases.
3. Clear touched claims. Each proposal atomically minimizes the token at every exclusive resource. After a dispatch barrier accept only if it owns every claim. Two accepted transactions therefore cannot share an exclusive resource. A loser owns nothing even if it won some claims. A partial winner may temporarily block another legal move. Count these stalls.
4. Scatter accepted payloads into disjoint cell lanes in scratch. One owner per affected packed word merges all changed lanes with untouched original lanes. Commit associated records from the same acceptance mask. Use stable segmented reduction for additive events, define saturation order and prevent overflow. Emit wakes, movement flags, RNG effects and accounting once per accepted transaction. No rejected event may leak.
5. Retry a bounded number of rounds for blocked proposals using a fresh snapshot and fresh claims. Start with one retry. Exclude already moved particles and displaced participants. Carry unresolved work to the next tick and rotate priority deterministically. Compare starvation and flow against the serial baseline. Record the chosen round count in the rule version.

Example: A→B and C→B contest the same vacancy. Only the owner of B can commit, and it must also own its source. For sand swapping with water, both resulting values come from the snapshot. Two unrelated moves into different bytes of one word commit through the same packing owner. A four-cell jet cannot tunnel through a newly claimed obstruction. Test each case across a workgroup boundary and at the world edge.

A full group or event buffer must never truncate a transaction. Count and scan before emission. Preflight worst-case payload capacity or stream deterministic chunks against the same snapshot with global claims retained across chunks. Complete all claims before acceptance and all required reads before commit. If a legal unit cannot fit, suspend before mutation, report the exact capacity and fail the release gate. Artificially tiny capacities must exercise recovery or an explicit diagnostic. Do not silently drop events, choose winners by append order or change the physics under memory pressure.

## Subsystem migration

| Sources | GPU implementation and critical checks |
|---|---|
| planet, orbit, crust, pockets, clouds | Packed addressing, compass tables, seed expansion, terrain layers and cavity placement. Compare exact generated state, central singularity, seams and boundaries. |
| matter, hydrology | Retain radial direction, corner tests, density displacement, lava mobility, fire duration, pore water and heat. Separate contact conversions from movement and mark consumed participants. Preserve steam fallback to atmosphere and saturated sediment during swaps. |
| hydraulics | Preserve bounded connected searches before experimenting with approximations. Retain 384 ordinary and 1,536 conduit search limits and shore reach up to 160 columns per side. Preserve inlet ordering, diagonal connectivity, momentum, up to four-cell rapid travel and spill ranges from source. |
| support, rubble | Seed checks from disturbed tiles. Traverse connected solids with stable neighbor order, deduplicate overlapping components and preserve 4,096-cell and 80-deep bedrock rules. Commit whole components with displaced fluids, buoyancy and attachment changes together. |
| atmosphere, weather, flora | Keep four layers of 128 regions. Accumulate emissions, moisture, dew, heat, precipitation and uptake in stable order. Preserve plants, flooded stems, roots, kelp references and tile reclamation. |
| paths, life, depths, underfolk | GPU-owned path frontiers, collision, oxygen, locomotion, deep water, jet carriage, post-flow footing, cave and ladder access. Revalidate routes after terrain commits. |
| villageLife, woodcraft, industry, rampart, raids, commerce | Stable entity turns and ordered events. Reserve resources and construction sites atomically as transactions. Preserve jobs, ownership, combat, markets, caravans, gardens and population limits. Check balances and death or cancellation mid-job. |
| powers, hands, interface, optics | Apply tools in packet order, respect charge recovery and pause, compute camera and UI state on device, issue bounded draw arguments and bind canonical buffers directly. Keep CPU font services. |

For pressure and support, first assign one bounded job per independent request with private scratch from a fixed pool. Process dependent requests in canonical order when they overlap. Use conservative spatial bounds, then validate actual touched cells and topology before commit. Requeue a stale search from its inlet or support seed. A search spanning submissions pins its input epoch or restarts on invalidation. Do not replace connected water with a coarse pressure approximation without a separate behavioral decision. Test sealed walls, diagonal leaks, siphons, hot contact, flooded foliage, submerged beams and overlapping collapses.

For CPU-era agents, retain ordered decision phases where the next agent observes a previous action. Parallelize read-only perception and independent jobs first. Keep routes, inventories, ownership, relationships, cooldowns and world edits on device. Convert unbounded recursion or dynamic collections to explicitly bounded work queues with tested exhaustion behavior. Audit the final executable for any host routine still deciding gameplay, including startup, checks and input interpretation.

## Evidence and failure gates

Profile first, then compare the affected workloads with fixed inputs. Record source revisions, toolchain, driver, device, memory configuration, power mode if observable, build flags, seed, packet stream, dimensions, budgets and concurrent load. Profile the current CPU before attributing cost. Capture GPU timestamps around graph stages with delayed query collection, plus CPU submission, waits, actual completion and presentation intervals. Distinguish bandwidth, atomics, occupancy, divergence and queue bubbles only where counters or controlled comparisons support the claim. Do not add overlapping scopes.

* Run current CPU defaults, a budget sweep in an isolated reference build, GPU equal-budget and GPU scale runs. Separate portable and tuned builds. Warm for 10 s, then collect at least three 60 s runs per acceptance workload, alternating order. Report median, p95, p99, worst, sample counts, dropped samples and headroom. Short probes guide development. Run full acceptance without compiler or profiler contamination.
* Include idle planet, sparse edits scattered across distant tiles, continuous dense sand with obstacles, mixed sand and water, breached reservoir, narrow conduit, flooded vegetation, lava and steam, large structural failure and busy settlements. Include a sustained mixed workload with enough independently verified eligible tiles for the scale gate. Test full-world activation for fairness and safe backlog, without demanding instant completion.
* Pair throughput with time to drain a fixed volume, grains settled per second, time to stable support, pressure response delay, mass budgets and actor outcomes. Measure both ticks and wall time. Compare settled-world idle cost, input latency, peak memory and startup. Investigate regressions before cutover.
* Exhaust small neighborhoods and adversarial conflicts. Run fixed seeds, repeat with different group shapes, stress queue wrap, slot reuse, timer rollover, reset, pause and five-step catch-up. Compare structured simulation fields and continuation after intermediate checkpoints. Use existing checks and add GPU-native check and workload entry points. CPU code may orchestrate tests and compare observations outside the player.
* Validate shader modules and Vulkan synchronization separately from timing. Exercise resize, minimized windows, swapchain recreation, missing features, failed allocation and device teardown. Render checks call render and assert bounded non-image contracts such as pass order, layout, visibility and unchanged gameplay/RNG. Review visuals manually. Never create or run automated image tests, captures, pixel comparisons, framebuffer hashes or visual fixtures.

## Delivery sequence

Each milestone ends in a buildable revision, focused tests and recorded observations. The CPU player stayed available during development. For historical comparisons, build it from Git outside the current application. Keep all intermediate builds reproducible against a specific Trame commit. Advance through the gates in the same assignment.

| Gate | Exit evidence |
|---|---|
| 0. Baseline | Clean isolated bases, existing checks, measured CPU ceiling, workload definitions, behavior ledger, pinned toolchain and device capabilities |
| 1. Compute foundation | Generic Trame program dispatches, writes persistent data, consumes indirect work, renders from it and returns a bounded status record. Negative cases and synchronization checks pass. |
| 2. Feasibility | Real 8,192² packed world, sand, water, radial gravity, sleeping, arbitration and direct rendering. Compare dense and sparse dispatch, global claims and local optimization. Show useful scaling under contention before broad porting. |
| 3. Complete physics | Contact, temperature, flow, pressure, atmosphere, seepage, topology, vegetation and collapse pass conservation, boundary, fairness and backlog tests. |
| 4. Complete world | GPU creation, reset, all actors, decisions, economy, controls, presentation and GPU checks. No hidden CPU world reads or gameplay updates. |
| 5. Release | Full behavior ledger reviewed, validation clean, performance results reproduced, memory limits verified, manual review status recorded, CLI and build instructions updated. Remove production CPU path and redundant uploads only after gates pass. |

If local arbitration stalls, compare an interior block solver on the same fixtures, measuring anisotropy and flow. If bandwidth dominates, optimize touched pages and pass fusion. If pressure dominates, batch independent searches. If sparse dispatch loses, compare direct traversal with unchanged selection. Reprofile each change. If a gate remains infeasible, retain the last verified player and report the measured shortfall and smallest decision required. Never claim completion by weakening checks or reducing the workload.

Integrate compatible Trame support first, verify its upstream commit, then pin that exact revision in Ember. Keep a tested rollback pair in Git history. Check a fresh build from the published pair. Verify default branches, normal pushes, clean owned worktrees and retained evidence according to repository rules.
