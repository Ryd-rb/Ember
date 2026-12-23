# GPU migration evidence

## Frozen reference

The reference is Ember `4add8a3cecd0c629e8f70b22865b773b0d3f3c21` with
Trame `45f93d298d19da2d791d1561b368db4a3932c423`. The current Trame
integration started at `341f461bbd1194b0b149643e0bb21e966bd8d654`. Keep the
reference player and its original build recipe available throughout migration.
The scope of the performance experiment is smaller than the player. A passing
experiment alone never authorizes switching the player.

Use the 64-bit Windows release build, Cargo locked/offline, Rust 1.98.1
MSVC, Node 24.22.3 and spirv-val v2026.3. The test machine has an AMD Ryzen AI
Z2 Extreme, 8 cores and 16 threads, 24 GiB of Micron memory configured at 8000,
and a Radeon 890M integrated GPU. Power plan was Turbo. Vulkan reported API
1.4.355, AMD proprietary driver 26.20.15.05 LLPC, graphics + compute + transfer
on a single queue, 64 timestamp bits, 10 ns per tick, synchronization2, dynamic
rendering and shaderInt64. Limits reported by vulkaninfo included 32768 bytes
of workgroup memory, 1024 invocations, 1024 on each local axis, group counts
4294967295 × 65535 × 65535, a storage range of 4294967295 bytes and subgroup
sizes 32–64. The device-local heap reported 11316887552 bytes and an initial
budget of 10751042560 bytes. Budgets change with concurrent use. Heap sizes
are not additive dedicated VRAM on this machine.

## Reproduction

Use a separate checkout named Pinned of the exact Trame reference. Follow
the [build guide](README.trame) for the original portable build with independent
replay. From its parent, with Ember checked out beside it, create two new
directories and run the following. They are disposable diagnostic comparators.
The script takes the CPU sources from the original Git object, never from a
working diff. The two new queue words hold the experimental cap and transfer
counter. Only the transfers variant adds work to the transfer function. Direct
Cargo comparators receive no independent replay credit.

```powershell
node Ember/bench/reference.mjs service service
node Ember/bench/reference.mjs transfers transfers
foreach ($variant in 'service','transfers') {
  $env:TRAME_APP = (Resolve-Path $variant).Path
  $env:TRAME_SOURCE_ID = $variant
  cargo build --manifest-path Pinned/bootstrap/surface/Cargo.toml --release --locked --offline --bin trame-player --target-dir "Pinned/.trame-build/$variant"
}
Remove-Item Env:TRAME_APP, Env:TRAME_SOURCE_ID
$bin = 'Pinned/.trame-build'
node Ember/bench/probe.mjs observe Ember.exe "$bin/service/release/trame-player.exe" "$bin/transfers/release/trame-player.exe"
node Ember/bench/probe.mjs time Ember.exe "$bin/service/release/trame-player.exe" "$bin/transfers/release/trame-player.exe"
```

The observation pass records per-step returns and asserts totals. The timing
pass runs separately without samples, instrumented transfers or compilation.
The 48-tick load is a short development comparison including initial motion.
Use longer, warmed, interleaved runs and concurrent 1080p rendering for any
release decision. No kernel ETW was collected because the token was unelevated.
Use workload timings for total CPU latency only, without stack attribution.

## Frozen behavior and scheduling

An input packet is consumed once. Interaction and menu actions precede the
simulation, touch marks occur before each due step, and tracking follows it.
Clamp elapsed time to 0–50000 microseconds. Spend one million units per step
at 120 or 30 units per microsecond, at most five steps with at most one
million units carried. Track any discarded time separately. For a fresh
world run clockwork, orchard, community, underground, realms and tradeRoad
in that order. Run matter, drain when Seeping, balance when Headers, collapse
only for Fresh and Loads, and afterFlow only for Fresh. Tick wraps from
2147450879 to 131070. Animation wraps modulo 491520.

| Reference modules | Ownership and acceptance boundary |
|---|---|
| planet, orbit, crust, pockets, clouds | Preserve packed tile addressing, radial compass, world generation order, seeds, geology, pockets, atmospheric state, tides, camera projection and RNG continuation. |
| matter, hydrology, hydraulics | Material properties, contact heat and phase changes, displacement, vapor and stored moisture. Preserve four-cell momentum, inlet topology, connected pressure and shore search bounds. |
| support, rubble | Connectivity, component limits, foundations, whole-body motion and displaced fluids. |
| atmosphere, weather, flora | Four atmospheric layers, 128 regions, climate and dew, precipitation, flooded plants, kelp and overlay lifetime. |
| paths, life, depths, underfolk | Stable identity, path decisions and collision, oxygen, caves, handholds, swimmers and post-flow movement. |
| villageLife, woodcraft, industry, rampart, raids, commerce | Ordered jobs, stock accounting, construction ownership, families and shelters, industry, defensible routes, combat, escorts and caravan trades. |
| powers, hands, interface, optics | Controls and cooldowns, tools and edits, packet ordering, clocks, camera, menu and geometry, draw counts, pass ordering and direct consumption. |

Every function in the five test modules retains its original expectation.
Treat setup, workload and inventory helpers as part of the invoking test.
The CPU build reports 797 functions. Its 14 finite predicates pass over
8182819 cases and 939087111 UM-S ticks. The independent source evaluation
counts 1285557995 work units. The installed gameplay check passes for seed
6221105. The shader audit covers 102 functions and 32 entry points.

| Reference suite | Comparison rule |
|---|---|
| laws (14) | Exact address, compass, down, orbit, stick, time, stamp, packing, materials, core, depth, palette, lunar and lava predicates over the original domains. |
| checks (28) | Exact terrain, poles, margins, camera, input, touch, pad, pointer, keys and reaction contracts. Preserve conservation, grove and all per-case assertions. Record settlement trajectories separately. |
| commerceChecks (16) | Exact stock, diet, collision, death and ownership checks. Preserve climbing, sealed edges, gaps, markets, circuits, rescues, return routes and merchant follow controls. |
| waterChecks (17) | Exact mass, phase and reservoir ledgers, seals, reach, wet layers, hot contact, floating limbs, climate, habitat, building, continuity and brush contracts. Preserve original slope tolerances. |
| scenarios (79) | Preserve every check and helper in validate, settlementSuite, villageWork, modeTests, flowSuite, damageSuite, weatherSuite, communitySuite, caravanSuite and the remaining calls. Exact assertions still apply to unchanged rules. Compare simultaneous trajectories separately before any change in acceptance. |

For the reference seed 6221105 the original and cap-8192 comparator both
return 1737604, 3602873, 492819 and 730560 for the first four 720-step cases.
The original activity mask is 2047 at 960 steps. Initial reservoir accounting
gives 624028 units, consisting of 588045 liquid, 24724 pore, 200 atmospheric,
8994 frozen, 2065 cloud, 0 barrel and 0 steam. The independent cloud count is
2065. The other seeds and expected sums remain in README.trame.

### Motion comparison fixed before tuning

[Load](bench/load.trame) fills tile columns 320–703 and rows 32–287 with eight
particles per tile and stationary baffles. Case 33 is sand. Case 34 splits the
particles evenly between sand and water. Both have 98304 eligible tiles and
786432 particles at tick zero. The test starts on a cleared planet and omits the
Fresh-only jobs. The CPU case number is one million times the case plus the cap.
Each entry below is a sum across the same first 48 steps of the original
in-place update with no rendering. A transfer exchanges two payloads, including
a swap, and counts once. No halo read, extra pass or rejected claim counts.

| Cap | Serviced tiles | Sand transfers | Mixed transfers |
|---:|---:|---:|---:|
| 4096 | 196608 | 1538412 | 1540260 |
| 8192 | 393216 | 3083602 | 3095087 |
| 16384 | 786432 | 6170824 | 6173767 |
| 40960 | 1966080 | 15422940 | 15495030 |
| 81920 | 3932160 | 30787940 | 30940742 |

For simultaneous movement, require exact seed, packing, contents at tick zero,
mass and stationary material preservation. Require single-turn exclusivity,
no tunneling, wrap or duplicated displacements and repeatable field results
at equal budget under alternate group shapes. Count demand and accepted
transfers independently. Require useful progress on **both** cases and
compare wall time to the same cumulative transfer thresholds. A changed
trajectory, pile or drainage result remains a review item. No new numerical
tolerance replaces a pre-existing gameplay expectation. These workloads do
not establish full physics, steady-state load or gameplay equivalence.

## Reference timing, 23 December 2026

The original portable executable completed the project replay with 11
workloads, 8160 steps and 134 gameplay checkpoints. Its 24-frame Vulkan
validation probe passed. For the seed above, reference cases 0–3 took
3.005, 9.857, 0.648 and 0.606 ms median respectively over 720 calls each.
Their p95 values were 4.708, 12.992, 1.134 and 1.073 ms. The timing pass
for the diagnostic service executable gave the following milliseconds per
step over 48 ticks per case.

| Cap | Sand median | Sand p95 | Mixed median | Mixed p95 |
|---:|---:|---:|---:|---:|
| 4096 | 2.672 | 3.082 | 3.053 | 3.795 |
| 8192 | 4.874 | 5.554 | 5.856 | 7.400 |
| 16384 | 9.141 | 10.083 | 11.486 | 13.937 |
| 40960 | 22.842 | 24.422 | 29.994 | 34.689 |
| 81920 | 46.612 | 50.947 | 63.605 | 70.190 |

Each row exhausted its cap on every tick. With the original cap the upper
bound at 120 Hz is 62,914,560 serviced positions per second even if all work
fits. Increasing the cap tenfold at this load raised median CPU time by
9.56× for sand and 10.86× for the mixture. Both exceed the 8.33 ms frame
budget before rendering. These observations describe the specified machine
and starting state. Temperature, power and other activity affect timing.
