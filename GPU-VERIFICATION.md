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

## Device material trial

[device.trame](device.trame) links a Vulkan-only test application. Use the
Trame revision pinned in [README.trame](README.trame). Its world has all
8192 × 8192 cells, the original one-byte encoding, the original tile layout
and an independent 1080p terrain pass. The application stores selection,
motion and rendering inputs on the device. It reads back 64 signed words
plus a runtime fault word on slot retirement. No terrain buffer returns to
the CPU. Cases 33 and 34 reproduce the reference loads. Case 35 is idle,
36 scatters 768 particles, 37 keeps every scheduler bit eligible, 38 checks
boundary transactions and 39 fills the inner 1022 × 1022 tiles.

```powershell
node Trame/tools/tramec-device.mjs Ember Trial.exe device
node Ember/bench/material.mjs validate Trial.exe
foreach ($shape in 'flat128','flat256','dense16','dense32','halfword','full') {
  node Ember/bench/variant.mjs $shape $shape
  node Trame/tools/tramec-device.mjs $shape "$shape.exe" device
}
$others = 'flat128.exe','flat256.exe','dense16.exe','dense32.exe','halfword.exe'
node Ember/bench/material.mjs compare Trial.exe @others
node Ember/bench/material.mjs time Trial.exe @others
node Ember/bench/material.mjs profile Trial.exe
node Ember/bench/material.mjs full full.exe
```

All destinations must be new. Run each timing pass without concurrent
compilers or validation. The diagnostic source generator alters only the
trial layout, work assignment or capacity. The GPU rules stay in Trame.

### Selection and ownership

The summary skips empty pages. [The scan](sieve.trame) rotates by the
exact cursor bit, counts each word, scans within 256-lane groups and
combines 128 group totals. Stable scatter selects a prefix, moves the rest
to the other bank and advances past the last selected ID. Each tile has
one rank. The report counts 64 positions per serviced rank once. The
scheduler-only test accounts separately for scheduled ranks and reports
zero physical service. With a continuously full mask both 81920 and 81919
ranks per tick complete the first cycle on tick 13. The checks verify
every selected rank and the next cursor across wrap. A cap of one carries
the backlog. A request over capacity reports required and available ranks
before seeding or stepping.

[Movement](drift.trame) uses the seeded radial compass, sealed corners,
sand displacement, accelerating water, deflection and spill paths.
[Transactions](transactions.trame) read the field before writes. The
source address XOR a tick salt plus one is injective, positive and fits
in a signed word. Atomic maximum on endpoints and path cells chooses the
highest priority. A move needs all its claims, so accepted endpoint sets
are pairwise disjoint. The resolved byte XOR is identical for both ends
of a swap. Disjoint bytes commute even in the same word. A comparison
implementation first collects byte changes, then the owner of the lowest
changed lane merges the word. Both release touched claims and run a single
retry against the committed field. A tick stamp excludes both endpoints.
Rejected attempts never add a transfer. Scheduled motion can wake sleeping
neighbors. This version has no cross-tick CPU queue or host rebuild.

The two masks and summaries live in the 18.76 MiB queue. Ranks and masks
take about 257 KiB. IDs use 4 MiB. The plan and payload use 20 MiB each.
A 256 MiB claim field lives across offer, resolution and release. Separate
256 MiB stamp and momentum fields avoid collisions. The 64 MiB change
array is scratch for the word-owner variant. These are allocation bounds,
not a measured peak or a final player layout.

### Development probes on the 890M

The first 48 ticks serviced 3932160 tiles per load. Sand completed 30715730
transfers and the mixture 30185499 including 179316 swaps. The original
48-step transfer totals were exceeded by tick 49 for sand and 50 for the
mixture. The following table reports median GPU frame execution in ms.
It includes the trial renderer. The sand and mixed columns use 50 ticks
at 81920, sparse uses 192 ticks of case 36 and world uses 120 ticks of
case 39 at the same cap. Dense groups test selection before executing.
All six variants matched the retired gameplay records for the comparison
streams, including inventories, two terrain reductions, transfers and
scheduler continuation. The reductions are diagnostic summaries and
cannot prove equality of every field.

| Work assignment | Sand | Mixed | Sparse | World |
|---|---:|---:|---:|---:|
| Compact 64 | 6.689 | 7.482 | 0.464 | 5.955 |
| Compact 128 | 7.428 | 7.548 | 0.607 | 6.102 |
| Compact 256 | 6.480 | 7.619 | 0.658 | 6.106 |
| Dense 16 × 16 | 15.598 | 16.578 | 9.071 | 14.855 |
| Dense 32 × 32 | 11.666 | 13.066 | 5.391 | 11.423 |
| Compact 64, two bytes per cell | 6.926 | 8.045 | 0.570 | 6.407 |

Keep compact 64 and byte packing as the initial configuration. A 32-bit
terrain binding exceeded the graphics compiler's 33554432-word limit,
so the expanded test used 16 bits. In a separate 128-tick profile, the
mixed atomic XOR path took 7.368 ms median and 7.835 ms p95. The word
owner took 8.014 and 8.617 ms. Both recorded 77230646 transfers. The
compute-only run took 7.341 ms median. Per-dispatch timing adds its own
barriers. Graphics timing was 0.293 ms median on the XOR run.

At the original 8192 budget the mixed and sand GPU medians were 1.104 and
1.015 ms. At 81920 the compact 64 runs completed 31986521 sand transfers
in 421.805 ms and 31403602 mixed transfers in 430.038 ms through queue
drain. Their observed rates were 621.48 and 609.58 million positions/s.
These include presentation and initialization commands, excluding pipeline
creation and teardown. At full capacity case 39 processed 49451188 eligible
tiles with 386869893 transfers across 48 ticks in 4.78035 s. This is
662.06 million positions/s and 80.93 million transfers/s at roughly
10 ticks/s. No inactive padding, empty-mask test, retry or halo access
contributes to the service count.

These are short initial comparisons of specific physical loads. They do
not establish full-player equivalence, sustained 120 Hz, the billion-position
goal or full-game frame pacing. The original reference remains available.

## Integrated development player

The first integrated preview used Trame
`50e18b7295a3254e43dc5b0258cde9cb6ca1f684`. The current development build uses
`1c4ffdc426a6f8fdc6911ed03f7aa8ed7339a4fb`. Run the following in a parent
directory containing that checkout and Ember. Use fresh output filenames.

```powershell
node Trame/tools/tramec-device.mjs Ember Integrated.exe play
node Ember/bench/world.mjs ./Integrated.exe
node Trame/tools/tramec-device.mjs Ember Physical.exe finite
./Physical.exe --probe 3 --workload --seed 6221105 --validation --samples
node Trame/tools/tramec-device.mjs Ember Trial.exe device
node Ember/bench/material.mjs validate ./Trial.exe
```

[The device plan](play.trame) links Trame simulation functions directly
into compute entries. Input is a bounded host packet. Creation and
regeneration expand the seed in dependency order. Separate device entries
prepare terrain, climate, trees, towns, fauna, underground habitats,
excavations and aquifers. A request to change planets resets queues,
motion history and clocks before accepting further tool edits.
The display reads the same resident storage that compute updates. An
interactive run uses the platform event stream. Probe cases inject their
own explicit test packets on the device.

[Clock and gameplay](turns.trame) use integer accumulation. The normal
target is 60 ticks/s with a quarter-speed rate of 15. The duration of
a rule expressed in ticks is unchanged in the simulation. It takes
twice as long on the wall clock as it did at 120 Hz. The six den passes
run in order. The same applies to the interdependent town, person,
construction, raid and trade decisions. Many decisions still execute
serially on the GPU. Neither commands nor completion reports ask the
host to pick a target, a path or a winner.

[Material service](reactions.trame) compacts eligible tiles in rotating
order. It reserves a prefix that can be serviced within 1,024 ordered
reaction units and carries the suffix. A thermal tile costs one unit
in addition to its marked cells. The prefix also runs two rounds of
[proposal, arbitration and commit](transport.trame) for ordinary sand
and water. One packed byte belongs to a single accepted transfer.
A deterministic integer priority claims both endpoints and the intervening
path. Atomic XOR composes disjoint byte updates to a common word. A
particle marked as updated in this tick cannot win a second movement.
A lost claim wakes the source for retry. A separate displacement counter
records occupied exchanges. Heat, fire, phase changes,
flooded vegetation and interactions with the wet store use the ordered
rules. Proposal retries do not add to the tile count.

[Pressure](pressure.trame) searches independent candidate inlets in
private workgroup scratch before ordered application. A conservative
read radius includes both the inlet and the shores searched. Replay
an affected proposal against current cells if a previous transfer
changed its region or wet storage is nearly full. The validation mode
also compares candidate results with the connected-flow solver.

[Support](anchors.trame) snapshots the pending queue, predicts the next
twelve tiles and prepares a local 256×256 contact graph for each. The
10×10 seed region includes the one-cell halo. Only a fixed result can
skip the ordered search. Movement, a patch boundary, a direction mismatch
or stale evidence sends work to [the ordered solver](rubble.trame).
The validation mode repeats accepted searches against current state.

### Underground backing

The last 65,536 words of the extended cell allocation hold two bits per
8×8 tile. Zero means no backing. Codes one, two and three mean basalt,
granite and limestone respectively. The seed, two noise scales and
depth below the original terrain determine the strata. Backing begins
at a tile-center depth of 12 cells. The foreground ore, fluid, gas
and temperature generators never supply these codes. Generation clears
the entire backing before rebuilding it. Gameplay writes, wet allocation,
digging and inventory accounting stay in their own address ranges.

A filled, aligned 4×4 block of rock or soil can hold a larger connected
formation against the backing. Foreground ice, timber, foliage and
individual loose pieces retain their movement and buoyancy rules.
The camera can see dark rock through a dug opening. The backing cannot
be mined, erased, flooded or collected. A pause-menu hint explains the
support rule. The CPU reference creates no backing in ordinary play.
Its new check runs the same small support experiment as device case 70
after all original checks have returned success.

### Test coverage and limits

[The integrated checker](bench/world.mjs) observes simulation words only.
Cases 66 and 67 exercise the old clock and wrap path. Cases 68 and 69
exercise the new rate, slow motion, pause, resize, reset, controller
and tool input, sleep and elapsed-time clamping. Case 65 checks pressure
and structural decisions and tracks motion. Case 32 follows all seven
water inventories, cloud consistency, wet page ownership, free-list
membership and the immutable backing. Repeated rendered and compute-only
runs compare every retired observation. These reductions provide strong
regression checks but cannot establish full state identity by themselves.
Case 70 tests the four backing codes, support of a complete block,
release of a broken block and changes of foreground material.
No image data is read back by these checks.

The original checks, water checks, commerce checks, scenarios and physical
law expectations remain intact. The portable build runs the installed
candidate and the independent source evaluator. The device experiments
do not by themselves establish equivalence to the old sequential sweep,
sustained performance, or qualification for production.

### Integration observations on the Radeon 890M

The portable reference and three device programs were built against the
same source inventory, SHA-256
`8e73c113ac858b8b5e5695506d6cbe1735ec185fc98c9eadf737885eda6310e6`.
The reference matched all twelve installed observations. The independent
replay observed 3,976 of 3,976 startup and frame decision outcomes,
11 original project workloads, 8,160 steps and 134 gameplay checkpoints.
All 11 reference tests passed. An earlier build had an unwitnessed branch
in the floating kelp helper. Both callers already checked the plant kind.
Removing the redundant inner branch restored full coverage.

The backing preview at seed 6221105 recorded 469,997 unbacked tiles,
184,215 basalt tiles, 225,369 granite tiles and 168,995 limestone tiles.
On a 721-step neutral trace the number of ordered support members
accounted for fell from 2,932,727 to 2,529,199. Both versions recorded
131 tumbles. With the new backing the 720 GPU frame samples after
initialization had a median of 15.685 ms, a p95 of 47.343 ms and a p99
of 61.270 ms. These are exploratory battery-powered measurements under
concurrent reference verification. The long tail remains a release
blocker. A first launch at the new executable path spent 216.49 s
compiling the largest society pipeline. The same pipeline took 28.5 ms
on a subsequent launch at that path. The Vulkan driver cache is external
to Ember. A display driver change or a new location can incur preparation
again. The startup window remains visible during interactive preparation.

The integrated executable had SHA-256
`5470fe5472ba9b55e75cbcb3107f874da5c255ea814b96ed43fad29f5628b94e`.
It passed the scripted control checks and the backing experiment. For
seed 6221105 all 192 diagnostic words matched at each of 112 paired
structural and motion observations and 721 paired water observations
with and without drawing. Total water stayed at 624,028 units for the
initial state and all 720 subsequent steps. Both backing reductions
and all four backing counts were invariant. The device law executable
reported the original 14 case counts, 8,182,819 cases in all, and a
zero failure mask. The separate material validation suite passed.
No production switch has been made.

### Parallel support and saturated sediment

The support solver uses the bounded workgroup loop in Trame
`319b0ba7fde5676f0d16e9e2afdfbbe704d75ae4`. Each group of 32 lanes
reads up to 32 consecutive members in the existing breadth-first order.
For duplicate discoveries, the earliest member wins and its neighbors
keep compass order. A hash collision triggers a search of earlier lanes.
The earliest stopping member limits contributions. Prefix sums allocate
new queue slots and a barrier separates this expansion from the next
read. The queue holds at most 4,096 members. The seed neighborhood and
the visited set of a successful proof can be checked independently.

A movement invalidates pending proofs within the complete region that
can be read. The original 145-cell bound on each axis included the 64-cell half
patch, the 80-step substrate check and one movement step. Moved contacts
request another inspection. A proof reaching the edge of its local graph
defers to the ordered implementation. This preserves the original
connectivity test, buoyancy and finite search limit.

[Case 71](rootTrial.trame) checks all 100 seed positions for each of
12 arrangements over 100 ticks. It compares with the original cluster
function, including member counts, the local sample mask, capacity,
direction boundaries and already moved contacts. At seed 6221105 the
first run found 184 nonmembers or moved starts, 40 direction exceptions,
30 patch exits, 290 movable results and 656 fixed results. The fixed
results included 100 moved contacts and 256 searches at the limit.

Plain wet sand now takes the same two proposal rounds as dry sand.
The moisture bit travels with the grain. The origin and destination
are scheduled for seepage. Thermal, vapor, fire and flooded plant
interactions still use the ordered rules. Cases 83 and 84 use the
isolated geometry of 33 and 34 and check material inventories on every
step. At the same seed through 64 steps, both served 81,920 tiles per
step. The 48-step sand run completed 30,715,730 transfers. The mixed
run completed 30,196,036. It retained 393,216 grains and 393,216 water
units, of which 13,688 were absorbed by step 64. The earlier mixed
run reached only 13,780 serviced tiles on that step. This change alters
the service schedule and subsequent trajectories.

On the Radeon 890M, the 721-frame neutral development run at 1920×1080
had GPU median, p95 and p99 times of 11.345, 16.237 and 21.509 ms.
The first frame included 1,960.761 ms of setup. The 96-frame isolated
mixed run measured 15.933, 18.393 and 32.700 ms. Its p95 costs included
4.255 ms for commit, 3.030 ms for proposals and 1.719 ms for resolution.
These are battery-powered diagnostics with `--kernel-totals`. The neutral
run and earlier trace had different concurrent loads. These runs
cannot establish sustained pacing or production readiness.

Build different transport group sizes with the same pinned Trame
checkout. Use one compiler invocation at a time.

```powershell
node Ember/bench/workgroup.mjs Trame Group128.exe 128
node Ember/bench/workgroup.mjs Trame Group256.exe 256
node Ember/bench/continuation.mjs ./Integrated.exe ./Group128.exe ./Group256.exe
```

The continuation check uses three seeds, full and partial groups,
input and clock cases, the structural oracle, mixed and dry sediment
and the 720-step conservation run. It compares all 192 diagnostic words
on each step. Timing samples and drawing commands are excluded.

The pinned integration built the reference and the 81-entry device
graph from inventory
`d821a030ce7b6d866c1590c7e6aba9ee176a2f2c0fc03d002e17190a4d8b02ff`.
The device executable SHA-256 was
`54bf903dabd165718383e3529f59f60c7733bdbe52e62ba09ad7c9b1ee9e92ea`.
All 1,321 rendered records across the eleven continuation scenarios
matched both compute-only variants at every word. The separate finite
graph passed 8,182,819 cases and both the material and integrated
device suites passed. The reference executable SHA-256 was
`09eb9bd9044d23dedeba64785ddef2fd3a752e7d3a005e4dcc8963a2d358e465`.
All 12 reference checks passed, including 8,160 steps across eleven
project workloads and 134 gameplay checkpoints. The replay observed
all 3,976 decision outcomes reachable through startup and frame
functions. These reference results describe the original trajectories.
The continuation comparison checks determinism within the new solver.

### Sustained mixed load and wide support searches

Cases 72 and 73 add dry or mixed flow to a populated planet. Four
triangular chutes outside the planet contain 1,792 stationary baffles.
There are 2,044 inlet positions per row. The grain supply runs every
fourth step and the mixed case adds water each step. The ledger counts
what actually enters and leaves. Cases 74 and 75 also audit inventories
each step. Cases 76 and 77 stop feeding at step 300. The ordinary player
has no external supply.

A tile must have heat or a movable occupant to enter the sweep. The
instrumented runs verify ascending rank from the rotating cursor, service
eligibility and the oldest wait. Each group shares a 10×10 neighborhood
and compacts actual candidates before movement. Validation compares
the ordered reaction classification with direct reads. Movement wakes
accumulate in bit masks before publishing active pages. Independent
inlet searches still commit in order. The service allowance grows
above 524 queued requests, up to 512 per step. Affected searches repeat
against the state left by earlier discharges.

The local contact graph now spans 256×256 cells. It stores exact
contact and substrate information and records how far each proof
read. A cached result requires the matching tile and matching data
through that extent. A movement invalidates nearby candidates out to
209 cells per axis including the 80-step substrate search. A single
fixed search can cover subsequent starts in its component. Cases 71
and 78 keep the smaller test boundary. Case 79 forces cache collisions
and checks a distant contact that alternates between present and
absent across 200 steps. All three compare against the ordered solver.

The sky pass reuses its target while the seed and viewport stay the
same. Trame refreshes it after target creation or invalidation. The
renderer samples the resident simulation buffers throughout.

```powershell
./Integrated.exe --probe 5200 --case 273 --seed 6221105 --frame-times --samples *> mixed.log
node Ember/bench/pace.mjs mixed.log 273 6221105 --gate
```

Cases 202, 272 and 273 use measured elapsed time for neutral, sand
and mixed runs. Omit `--workload` for these. The timing check discards
at least ten seconds after initialization and evaluates the following
minute. It reports device and host rates, graphics, submission,
presentation, service and dropped time separately.

A development run on the Radeon 890M at 1920×1080 with seed 6221105
completed 3,601 steps in 60.010 s after 10.014 s of warmup. Every tick
serviced 81,920 distinct eligible tiles. This gives 314.607 million
positions/s, 50.0% of the original 120 Hz objective. The 3,717 frames
included 3,292,713,190 accepted transactions, with no clamping or lost
time. GPU median, p95, p99 and maximum were 14.985, 21.411, 27.232 and
36.068 ms. Both pacing limits failed. Across a separate 4,800-step
scripted run, maximum service wait was one tick, peak inlet depth 968,
oldest inlet 26 ticks and pressure discharges 239,266. The mixed audit
passed 721 consecutive inventory checks. This is development evidence.
Production still requires the complete repeated workload set.

The checked development revision used source inventory
`23e6fcce53f177b1f90a4a2d690c0a76d4a05433719e54fd401d5f42a302a2b2`.
The 98-entry player, material and finite suites passed. Across 13
scenarios, all 1,721 rendered records matched both compute-only variants
at all 192 words. The portable reference passed 12 tests including all
134 gameplay checkpoints over 8,160 steps. Its independent replay
observed all 3,976 startup and frame decision outcomes.

## Integrated four-round player

The player keeps one 32-bit motion key with six velocity bits for each
cell. This saved 256 MiB. A stripe of 2,048 cells expires per tick.
The sweep takes 32,768 ticks against a key period of 33,554,432 ticks.
Case 80 crosses that period and checks expiry, live velocity and mass.
Motion keys and arbitration claims follow the terrain's tile order.

Pressure still explores up to 384 ordinary or 1,536 conduit cells and
walks each shore up to 160 columns. A 32-word map records inspected 2×2
blocks. An apron covers neighboring reads. Aliases cause extra checks.
When several requests overlap, a second parallel search sees predicted
earlier independent transfers through the released claim buffer. Ordered
commit repeats every search affected by an earlier correction. Tight wet
page capacity forces current-state evaluation. Audit runs compare these
decisions with the original serial outlet, source and jet selection.

On 4,800 mixed steps this reduced pressure commit time at p95 from 2.292
to 1.148 ms and at p99 from 4.793 to 1.986 ms. The second pass added
0.027 ms median and 0.589 ms p95. These are separate pass percentiles.
Every observation matched except the count of repeated searches.

The rock survey now refreshes after generation or a foreground rock edit,
including collapse. A separate 4,800-step comparison matched in all 192
words each step. The survey fell from 1.366 to 0.038 ms median. Storm
inputs use parallel row masks followed by the same ordered brush rules
and seed. This brought active brush time down from 4.116 to 0.133 ms
median excluding row preparation.

### Motion rules 3 and 4

In rule 2 a conflict loser could retry, but a blocked particle could
not. A vacated cell was locked until the next tick. An eight-cell breach
took 565 ticks to deliver 1,240 of 4,960 water units, compared with 407
in the CPU reference. Rule 3 allowed blocked sources into the second
round and marked the material left by exchanges. An ordinary move into
air leaves its source available. This brought the time down to 444 ticks.

Rule 4 offers up to four successive rounds. A tile has two 32-bit masks
of waiting sources. A stable prefix over them preserves tile and cell
order. A successful transaction reserves both endpoints and the full
path. Failed proposals release their claims. An accepted or displaced
particle cannot move again in the sweep. The later pressure and support
phases keep their own rules. A wake is retained on final contention.

The earlier comparison between first- and second-round win counts
stopped describing the new rule. For example, on step two of the
flooded grove, 23 first-round moves made space for 24 in the second.
The checks now bound transactions by original occupants, require each
new mask to be a subset of its predecessor, reconcile every enqueue
with its compacted entry and check that winning sources leave the mask.
Four sealed shafts across tile boundaries verify each intermediate
opening and both material inventories. No retry earns service credit.

An enclosed lava cell has lava in every direction. With this snapshot
there is no exposed edge, accessible path or first radiation contact
outside the melt. An adjacent change wakes it. A direct neighborhood
check audits the shared classification. A 5×5 melt has 16 exposed cells.
Replacing its center with water must cause a quench on the next step.

Two scheduling tests deliberately wake empty pages. The trial graph
checks the raw prefix before eligibility filtering. It requires the
original cap of 8,192 out of at least 8,193 requests, and 1,024, 2 and
0 across successive banks including duplicates. Empty banks receive no
physical service. For the original scripted scenes, report words 191
and 190 give requested and inactive tiles. The difference equals service
plus deferrals. The fed scenes instead report sand and water moves.

The device trial passed 28 scenes spanning 2,328 frames including all
nine powers, depletion and the fractional clock reset on a mode change.
All 192 words matched across 540 steps of direct and masked storm input.

### Reproduce the checks

Use a fresh destination outside Ember for each executable and one
compiler target at a time. The variant builder prepares two temporary
units beside the sources and verifies their bytes before removal.
```powershell
node Trame/tools/tramec-device.mjs Ember Integrated.exe play
node Ember/bench/workgroup.mjs Trame Conditions.exe trials
node Ember/bench/world.mjs Conditions.exe trials
node Ember/bench/workgroup.mjs Trame Half.exe 128
node Ember/bench/workgroup.mjs Trame Wide.exe 256
node Ember/bench/continuation.mjs Integrated.exe Half.exe Wide.exe
node Ember/bench/probe.mjs behavior Reference.exe Integrated.exe
node Ember/bench/probe.mjs tasks Reference.exe Integrated.exe
node Ember/bench/pace.mjs --series Integrated.exe
```

The shared gameplay graph passed 61 original scenario functions, including
marketplaces, raids, rescues and connected pressure. Use the same build
command with entry `fixtures`, then run the executable with
`--probe 3 --workload --seed 6221105 --case 0 --validation --samples --fast-compile`.
The first seven report words must end at `0 0 61 3 0 0 0`. The fast
compilation hint is restricted to probes and excluded from timing.

The CPU reference passed the original finite checks and the independent
replay over 8,160 steps and 134 checkpoints. The replay covered all 3,978
startup and frame decision outcomes, including the rock exchange regression.
All 11 expected workload sums are unchanged. The separate seed check uses
`node Ember/bench/probe.mjs seed Reference.exe Integrated.exe`. It compares
two reductions per domain for terrain, world state, queues and flooded
plants along with wet page counts, seed, tree count, magma, aquifers and
region count. Matching reductions alone cannot prove state equality.

### Physical completion at the same clock

All tasks ran for 720 steps. The release was at the start of step 17. The table
gives the number of ticks after release until the same amount reached
the far side. The two final columns give the delivered totals at step
720. The rock test counts landed blocks. The clock for this comparison
is 60 Hz for both. In each scene the device's audited and ordinary paths
agreed on every reading, including the peak height field.

| Scene | Target | CPU ticks | GPU ticks | CPU final | GPU final |
|---|---:|---:|---:|---:|---:|
| Eight-cell breach | 1,240 | 407 | 305 | 2,152 | 2,720 |
| Narrow conduit | 16 | 16 | 16 | 123 | 123 |
| Flooded vegetation | 1,240 | 407 | 306 | 2,152 | 2,566 |
| Lava contact | 1,240 | 494 | 398 | 1,835 | 2,271 |
| Sand hopper | 896 | 56 | 36 | 3,062 | 3,344 |
| Structural failure | 12 | 102 | 102 | 12 | 12 |

Peak heights matched in all five material scenes. Water first crossed the
breach one tick earlier in the three wide releases. This is a visible
consequence of the new movement rule. The narrow flow and all structural
readings matched the reference. On these small isolated tasks, CPU step
time was lower than the cost of a rendered GPU step. Use the dense
transfer comparison for computational throughput.

### Equal-budget physical tasks

Use the original `service` and `transfers` executables described above.
Run `node Ember/bench/probe.mjs race Integrated.exe SERVICE.exe TRANSFERS.exe`.
The counter build locates the first CPU tick reaching 3 and 30 million
transfers. The uninstrumented service build runs exactly that many ticks.
The device counts accepted transactions and pressure discharges, subtracts
absorptions and omits other ordered moves. Its elapsed time starts at
submission and ends at observed retirement, after pipeline setup. CPU
wall time includes process setup. These short tasks advance one step per
call with no real-time throttle. They exercise the original isolated
sand and mixed loads. The populated real-time workloads remain separate.

Three trials at each budget alternated direction. The table gives median
milliseconds to 30 million transfers with the packed player before the
chart optimization. GPU rendering draws a 1920×1080 frame every step.

| Tiles | Material | CPU ticks | GPU ticks | CPU ms | GPU compute ms | GPU rendered ms |
|---:|---|---:|---:|---:|---:|---:|
| 4,096 | Sand | 1,074 | 920 | 2,982 | 1,604 | 13,319 |
| 4,096 | Mixed | 1,092 | 913 | 3,576 | 1,745 | 13,205 |
| 8,192 | Sand | 489 | 463 | 2,630 | 899 | 5,707 |
| 8,192 | Mixed | 502 | 459 | 3,279 | 1,080 | 5,630 |
| 16,384 | Sand | 243 | 232 | 2,438 | 558 | 1,939 |
| 16,384 | Mixed | 252 | 230 | 3,040 | 680 | 1,926 |
| 40,960 | Sand | 95 | 93 | 2,304 | 353 | 782 |
| 40,960 | Mixed | 94 | 92 | 2,981 | 451 | 861 |
| 81,920 | Sand | 47 | 47 | 2,248 | 273 | 481 |
| 81,920 | Mixed | 47 | 48 | 2,937 | 570 | 801 |

The headless CPU was quicker than drawing each tick at the two smallest
caps. At the target cap the slowest rendered results were 492 and 802 ms.
Even counting only the CPU calls at or above the observed median gives
at least 1,111 and 1,466 ms respectively, independent of startup. All
trials reproduced the same tick counts and transfer totals at each cap.
Different trajectories still require separate gameplay review.

### Development measurements at 60 Hz

The development player used source inventory
`927dcc5bdf8d3b9b5b5b887a220b55db79b93a409d9c76ccf0782940621bd574`.
The original 8,182,819 finite cases and the material suite passed.
Four seeds matched the reference. All 192 reported values agreed for
3,791 records across 22 scenarios on each of the 64-, 128- and 256-lane
transport variants. The 64-lane run included rendering. The other two
ran compute only. These observations cover the available Radeon 890M.

The following runs used AC power and concurrent 1920×1080 rendering,
with seed 6221105 and no validation or kernel profiling. Each discarded
at least 10 seconds after initialization. The first 60 seconds at the
fence gave the following GPU frame times in milliseconds.

| Case | Seconds | Frames | Ticks | Hz | Median | p95 | p99 | Worst |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Fed mixture, 273 | 60.0083 | 3,601 | 3,600 | 59.992 | 12.741 | 14.697 | 16.154 | 22.631 |
| Repeated disasters, 201 | 60.0113 | 3,601 | 3,600 | 59.989 | 11.163 | 13.688 | 16.414 | 28.983 |

Both runs preserved elapsed time and all timing samples. The mixture serviced 81,920
distinct eligible tiles per tick for 314.529 million positions/s,
half the original 120 Hz comparison. It committed 3,292,274,545
parallel transactions, including 26,066,643 swaps. No ordered
work was deferred. A separate 4,800-step script recorded a peak of
313 inlet requests, maximum inlet wait of 26 ticks and maximum tile
wait of one tick, without overflow.

The disaster run showed a different problem. A tile waited 20 ticks
inside the first measured minute. The maximum reached 26 later in the
run. The tool script reached 33. Running out of ordered reaction work
postponed the entire remaining tile list. Resolution of this delay,
the complete three-run series, behavioral review and the final build
checks remain open. The CPU reference is still the default entry.

### Integrated scheduler and storm checks, rule 5

The 60 Hz device experiment now uses Trame
`79a5362874dedf732e85b72ecbc31013fb75aef7`. The unmodified CPU expectations
passed for the shared cave and support rules, with 8,182,819 finite cases,
11 workloads, 8,160 steps and 134 gameplay checkpoints. All 3,984 startup and
frame decision outcomes appeared in the independent replay. The device matched
the initial state observations on eight seeds. The trial graph passed 47 cases
in 2,348 steps and a pair of 540-step storm runs. The default remains the CPU
reference during this work.

The device passed all 8,182,819 finite cases, all 61 original gameplay
scenarios and the earlier material suite. Across 27 scenarios all 192
observations agreed on each of 5,295 steps across the rendered 64-lane
and the compute-only 128- and 256-lane variants. These include two
whole-world water audits during repeated edits. Separate capacity tests
ran for 1,309 steps. At equal budgets all 592 comparable steps matched.
The lifecycle run matched all 112 uninterrupted steps while exercising
zero extents and two target rebuilds.

* When a tile would exceed the 1,024 ordered operations for a turn, keep
  that tile queued. Independent motion in later tiles can proceed. Count a
  tile once only if serviced. The rotating cursor returns to the oldest
  deferred section. A saturated turn still has work waiting.
* A water search uses 64 lanes to visit up to 16 points in queue order.
  Reconstruct a visited coordinate from its first incoming edge on collision.
  An alias switches to the exact table. A forecast includes earlier discharges
  in intake order. Recheck only affected proposals for up to ten rounds.
  The ordered pass resolves remaining dependencies before committing.
  Paired elbow tests exercise both table paths. Cases 93 and 94 take a water
  census immediately after external edits and verify all reservoirs again
  after the tick. They also check pressure, structure, wet storage, movement
  claims and stamps. These extra audits are excluded from timing.
* Cave carving distributes disjoint rows. The support walk can continue
  from its checked prefix. Changes invalidate any overlapping search out
  to its observed radius plus the substrate and movement reach. Cooperative
  searches stop after 512 batches and use the original walk if necessary.

Development runs on the 890M with seed 6221105, 1920×1080 rendering and
`--workload --kernel-totals --samples` used source inventory
`2ea62cf8a3579498641386f121712f1daab1682524ee3ec749b2534fdc9e5679`.
Each submitted frame requests a tick. The table gives GPU milliseconds
including world creation in the first frame, without a warmup.

| Workload | Case | Frames | Median | p95 | p99 | Highest tile age |
|---|---:|---:|---:|---:|---:|---:|
| Painting | 100 | 2,520 | 12.708 | 15.312 | 16.364 | 127 |
| Repeated floods | 1 | 2,400 | 15.106 | 22.944 | 26.335 | 18 |
| Fed mixture | 73 | 1,200 | 13.243 | 15.075 | 16.037 | 1 |

These scripts diagnose individual stages. The flood misses both frame
limits. An earlier live flood test of the independent scheduler
managed only 35.46 ticks/s over 60.035 s and clamped 24.219 s. Resolve
pressure contention, ordered service delay and the full release checks
before retiring the original entry.

### Plumes and pressure chains, rule 6

The pressure forecast distinguishes the earlier departure and the
later arrival at a single cell. A second inlet may refill a vacancy
left by an earlier discharge. It cannot displace the same gas twice.
The forecast still uses the original crest, search limits, shore order,
water storage and jet rules. Cases 350 and 351 exercise both outcomes.

Uncovered smoke and steam that cannot expire this tick use the existing
wind and vacancy arbitration. Age is rolled once at the original cell,
including a blocked plume or a lost claim. A flame can join this phase
only when quenching, radiation, fuel events and lifetime changes are
excluded for this step. Cases 352 and 353 check all 1,536 cells in open
and sealed chambers. Exactly 107 smoke and 77 steam cells aged in each.
Cases 354 and 355 check evaporation and condensation above a flooded stem.

The 890M run used seed 6221105, 1920×1080 and inventory
`af5e2c4c3c996af73001f8277d9c78e91d86b1273f23327be6c0b98294d4b1c1`.
The late part of the 2,400-step storm script replayed 145 searches in
the ordered pass, down from 12,688 over the same 1,200 steps of rule 5.
In the 320-step comparison, the breach, conduit, flooded grove, sand and
support progress matched. Lava contact delivered 930 units instead of
928, with 176 quenches instead of 174. The busy town retained 383 of
384 residents at 720 steps, previously 384. Smiths in both versions made
tools and spears (craft mask 9). The supply cutoff audits returned to
624,028 water units by step 2,100. These differences follow the versioned simultaneous
motion and scheduling changes.

| Real-time development run | Measured seconds | Ticks | Hz | GPU p95 ms | GPU p99 ms | Peak tile wait |
|---|---:|---:|---:|---:|---:|---:|
| Painting, 300 | 60.0055 | 3,601 | 60.011 | 15.558 | 16.974 | 78 |
| Floods, 201 | 60.0112 | 3,600 | 59.989 | 16.861 | 20.395 | 21 |

Each used a ten-second warmup. Neither run clamped elapsed time, dropped
steps or reached the inlet capacity. The peak queue depths were 580 and
1,180. Floods still missed the p95 limit. Ordered work accumulated during
continuous painting. The timing reader now sums each frame's inlet overflow
count and checks the peak intake depth separately.

### Exposed lava, rule 7

A melt with no seeded cooling, quench, heat transfer or gas displacement
can use simultaneous vacancy claims. Keep the same mobility roll across
retries and continue to wake the perimeter. The test chambers include
128 different positions, a sealed perimeter, lateral spill over four
cells, a blocked heat ray, a full eight-cell ray, conduction and smoke
displacement. The pressure search checks a second tag before switching
to the exact table. A bent pipe with a side branch exercises both aliases.
All 61 device trials and the paired storm check passed.

At step 320 the hot basin contained 937 units past the threshold and
156 quenches. The seven water stores still totaled 4,960. Compared with
rule 6, all observations except the rule number matched for the other
four basins, falling structure, town and 721-step water audits. The
source inventory was `d619a9238f7ab09c1851185edbcfba9407588734ae742027b56544030a4fc769`.

At the same clock, resolution and seed as rule 6, painting reached
60.014 ticks/s, with p95 15.295 ms and p99 16.615 ms over 60.003 s.
The peak tile wait fell from 78 to 34. Floods serviced new activity
more quickly, with peak tile wait down from 21 to 6. They sustained
59.966 ticks/s over 60.001 s but needed 293 catch-up frames and
missed pacing at 27.142 and 29.858 ms. Neither run clamped elapsed
time or overflowed the intake queue. These remain development probes.
A separate profiling run had an 11-second submission gap. The real-time
painting run did not reproduce it.

### Water and heat scheduling, rule 8

Use the existing movement prefix scratch after its last consumer.
Groups of 256 tiles pack new inlets, sharing eight words of bits. Scan
their sizes, then publish the ring in the original cyclic rank order.
When capacity can be reached, run the original ordered insertion with
all reactivation checks. Cases 364, 365 and 371 cover ring wrap, twelve
requests competing for one opening and 24 pre-existing requests on
two pages. Fourteen pressure refinement rounds leave unresolved joins
to the ordered search.

Only the eighth tick changes residual heat. The other seven still
reschedule the tile, even when it contains no movable cell. Use the
original seeded cooling, snow, moisture, fuel and ray decisions to
distinguish a local wake from a reaction. Cases 366 to 370 cover both
branches of snow and warm water plus two scheduled heat losses.
Across 69 trials and 2,379 steps, all original assertions passed. The
eight starting seeds matched. The five 320-step basin runs retained
the same outcomes as rule 7 except for lava, where 950 units crossed
and 152 quenches occurred. Both cutoff ledgers returned to 624,028 units.
The 720-step town still ended with 383 residents.

On the same 890M, 4,320-step painting and flood profiles reached GPU
frame p95 values of 15.782 and 17.893 ms. Late in the flood profile
the median serial intake stage fell from 562 to 7 µs. Its two parallel
passes took 7 and 5 µs. The peak painting delay fell to 28 ticks.
The 2,160-step mixture reached p95 14.447 ms. These are development
measurements from source inventory
`cf1654dd2e5a1b8f5ff42bb2e9a7b3b1db998e06151760ea005ec12e753b3eb8`.

### Pressure transfer and shading, rule 8

Pressure searches forecast the earliest safe sequence of transfers.
Disjoint changes and departure/refill pairs commit as packed byte
deltas. The device applies plant release, plant storage and jet impulses
in intake order. It retains the ordered path for unresolved dependencies
or a tight overlay store. Cases 372 through 381 compare both paths over
720 storm steps and four refill examples, with and without a submerged
stem and a displaced gas. All 192 reported fields agreed. The first
experiment excluded plant updates from parallel execution and only
handled 306,788 of 1,603,663 requests there. The second kept these
updates in order and handled 1,585,954 requests in parallel.

The scene shader skips sky, cave and distant rock work behind opaque
material and skips neighbor exposure lookups when the detail weight
is zero. No texture, draw or viewport was removed. The same 4,320-step
flood profile reached median graphics time of 3.693 ms, down from
3.920 ms. Overall p95 improved from 17.893 to 16.812 ms and p99
from 19.985 to 19.454 ms. The median cost of applying pressure late
in the run fell from 889 µs in the first experiment to 25 µs. A chain
of corrections on step 4,314 still took 14.871 ms to apply. Painting
reached p95 15.477 ms and the fed mixture 14.292 ms. The 25,744
steps matched rule 8 before these optimizations, excluding the new
profiling counters. The source inventory was
`01a38559790fa6710268778cd6eeee0214e11be612b1968b13c105a0775ecf8e`.

### Rejected movement change

A trial of rule 9 let rising gas and closed pockets leave the ordered
queue early. Cases 382 to 391 checked gravity in both hemispheres,
direct displacement, occupied fire, cooling and the release of submerged
wood. All physical assertions passed, as did the existing supply ledger.
The flooded grove delivered 1,228 units in 320 steps, down from 1,234.
The hot basin delivered 979 with 161 quenches, up from 950 and 152.
The five peak heights matched. Both wet basins retained 4,960 water
units across their reservoirs.

The storm p95 regressed from 16.812 to 19.383 ms, with p99 26.305 ms.
The first settlement also missed both early crafts. A separate pair
of 3,600-step runs tracked town resources with the other 176 fields
unchanged. In that town a worker in range, wood, a live house and
enough stone or bars coincided on five ticks, previously 90. At the
two original craft ticks the town had zero stone instead of eight.
The baseline craft history is a bit set. It acquired tools on tick
392 and spears on tick 559. The value 9 means both kinds were made.

Keep rule 8. The ten new physical checks stay. The uphill and sealed
sources keep their ordered turns under this rule. The settlement
checks also require the two craft transitions for the original seed.
The storm brush optimization is independent. Vacant cells in each
of ten disjoint sources can fill concurrently. Each source with a
quench pair keeps ordered brush edits. A paired test checks results
against ten direct pours.

### Pressure search and restored movement order, rule 8

Search up to 32 queue entries at a time with 128 lanes. The first
64 still elect the original crest. Four masks and a rank within
each mask preserve breadth-first order. Stop the batch at point
127 for the original conduit test. The next synchronization already
waits for readers of the outlet score, so one extra barrier per
batch can go. The earliest changed inlet bounds the next refinement
sweep. Clear departure and refill tickets separately so the stable
prefix retains its claims. After 26 rounds, resolve any outstanding
conflict in intake order.

A sealed drop or cooling-free melt with no possible motion can take
its stamp directly. Only use this shortcut while the tile is still
asleep in the next bank. A change to a neighboring cell wakes the
tile and invalidates the shortcut. Store these masks in the movement
plan buffer before proposals need it. Keep the original cap, contact
order and delayed wakes. The paired 720-step storm disables both
this shortcut and the parallel pressure commit in its control run.

The 4,320-step storm script now needed 23 ordered corrective searches
in total. Of 1,532,062 inlet requests, 748 remained for the ordered
pass. Storm frame p95 was 16.697 ms and p99 was 17.778 ms. The
95th percentile missed the limit by 27 µs. Painting reached
15.883 and 17.203 ms. The 2,160-step mixture reached 14.423 and
15.231 ms. Peak waits were six, 28 and one tick respectively.
These were scripted profiles of source inventory
`cdb89700e82a0265ac86404dc767e9be4c306e65b907ee0239f6507f91e4d374`.

All 79 trial cases passed in 2,391 steps. The direct storm, pressure
and four refill pairs matched. The device matched the eight starting
seeds. The 25,744-step comparison with rule 8 agreed on 4,837,220
values outside the counters for shortcut use, forecast replay and
pressure work. The separate 780-frame memory probe sampled Windows
GPU process counters 46 times during validation and two swaps of the
presentation target. Peak reported dedicated and shared usage were
1,032,753,152 and 30,343,168 bytes. Peak process working set was
234,016,768 bytes and sampled private bytes peaked at 1,177,337,856.
These counters may overlap.

A fresh executable name on the 890M took 73.407 s to initialize.
The same location subsequently took 328 ms. In-place verification
reproduced 6,815 records across 22 checks with all 192 values equal.

The live player used AC power and no validation or kernel profiling.
These are one-minute checks after a ten-second warmup. Each measured
interval had 3,601 frames, zero clamped time, no dropped steps and
no inlet overflow.

| Case | Ticks | Seconds | Hz | GPU p50 ms | p95 | p99 | Worst | Peak wait, ticks |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Painting, 300 | 3,600 | 60.0035 | 59.997 | 13.729 | 15.581 | 17.032 | 30.469 | 26 |
| Floods, 201 | 3,601 | 60.0112 | 60.005 | 14.708 | 16.410 | 17.414 | 22.734 | 7 |

The flood interval had no catch-up frames. It had just 260 µs of
p95 headroom. Frames 4,321 through 5,040 (zero-based) had
p95 of 17.164 ms. The
full alternating series and the comparison with the tuned CPU are
still required. The CPU entry remains the default.

The larger service buffer matched all 192 values over 644 steps at
the normal budget. Scripted runs with seed 6221105 omit creation
in the following numbers. In 719 steps of mixed supply per setting,
caps of 81,920, 90,112, 98,304, 106,496, 114,688 and 131,072 tiles
gave GPU frame p95 of 15.009, 14.608, 15.062, 15.285, 15.734 and
16.403 ms. The highest cap serviced 131,072 per step and recorded
459,497,573 transfers and 1,601,831 swaps. With 1,044,484 tiles
initially active, the 95-step measurements at 81,920, 131,072,
196,608, 229,376 and 262,144 tiles reached 503, 644, 757, 799 and
831 million positions/s respectively. Frame p95 climbed from 9.965
to 20.155 ms. These are short trials. The one billion stretch goal
remains open.

The portable CPU replay passed 11 workloads and all 134 checkpoints
over 8,160 steps. The integrated device suite passed the lifecycle,
eight seeds, 8,182,819 finite cases, material tests and 61 gameplay
scenarios. Across 28 scenarios and 5,695 steps all 192 fields agreed
at every step for 64, 128 and 256 lanes.

### Rejected route cache

A trial precomputed the local slide or rest of each plain source.
Any intervening wake invalidated the entire tile. In two new checks,
a grain vacating a pocket made a waiting drop release its submerged
stem. The checks cover a shared tile and neighboring tiles. The first
version of the checks read cleared scratch counters after the next
unused tick slot. Sampling the first movement round fixed the checks.
All 81 scenes passed in 2,393 steps, plus the paired storm and refill
runs. Local shading shortcuts and alternate pressure tickets were also
enabled.

The 4,320-step storm used 556,042 planned rests and 109,283 planned
moves, with 1,480,596 invalidations. Painting had 1,744,367
invalidations. Frame p95 was 16.721 ms for floods and 15.942 ms for
painting. The 2,160-step mixture reached 14.358 ms. Discard the route
cache and the extra shading branches. Keep both new physical checks.

### Dependency checks for connected flows, rule 8

In a local pressure table, the slot and the upper 15 bits of a
position identify a cell. Those bits include the full row and
the two upper column bits. The primary slot determines the low
column bits directly. The second slot uses an odd column stride,
so it also distinguishes the remaining 11 bits. Store this tag
below the original priority. A competing lane can distinguish a
duplicate from a collision without fetching the previous edge.
Keep exact search after a collision in both tables.

The forecast stores the cells read during the connected search
and shoreline walk in a 64 by 64 wrapping bit map. A change to a cell
that aliases a set bit can cause an extra search. A hit never changes
the result on its own. The separate test around the intake tile covers
crest selection and its boundary. Each of the 128 lanes stores one
word of the finished map. The ordered fallback still runs the original
search with exact membership.

Cases 392 and 393 verify that a grain's departure frees a path for
water. Two positions 4,096 columns apart test both pressure tables.
Cases 394 through 397 put two water columns on opposite sides of a
word boundary, including a search spanning the last row of the map.
A solid divider leads to two discharges without a repeat. Replacing a
single wall cell with water leads to two discharges and one revision.
All 85 cases passed over 2,397 steps and all six paired checks agreed.

Queue diagnostics distinguish live state from temporary memory. In
nine validation scenes the full queue reductions occasionally
differed after a repeat was avoided. The persistent queue reductions
agreed. To localize the difference, instrument both players by
changing only the second reduction in `inventoryBooks`. Include
`Stack` through `Stack + Conduit - 1`, `Forebay` and `Outflow` in that
pair. These are the search list and outlet fields that `vent` writes
when checking a forecast against the original algorithm. Keep the
first reduction unchanged.

For cases 80, 84, 75, 85, 87, 88, 92, 76 and 77, the instrumented
players reproduced all 190 unmodified words at every step. Removing
the list and outlet contributions by XOR and modular subtraction
accounted for all 85 differences in 6,729 records. The remaining
reductions agreed throughout. No release build substitutes this
diagnostic for the persistent-state check.

The 4,320-step storm asked for 1,532,062 searches and committed 842,376
pressure exchanges in both builds. Repeats fell from 1,176,595 to
1,130,244. The same 748 jobs reached ordered resolution with 23 serial
searches. In the second half of the storm, forecast p95 fell from
3.015 to 2.872 ms.

| Scripted steps with drawing | Frames | GPU median ms | p95 | p99 |
|---|---:|---:|---:|---:|
| Storm | 4,320 | 14.908 | 16.516 | 17.588 |
| Repeated pours | 4,320 | 13.947 | 15.698 | 17.127 |
| Mixed | 2,160 | 13.156 | 14.664 | 15.857 |

One real-time trial per workload, after ten seconds of warmup, gave
3,601 frames and 3,601 ticks per measured minute. Pours ran at
60.012 ticks/s with p95/p99 of 15.539/17.127 ms. Storms reached
60.009 with 16.245/17.296 ms. Neither run clamped or lost time.
The highest reported ages were 26 ticks for a tile
and 43 ticks for an intake. These are development results.

### Distant terrain and moving rock

On the 890M a refresh of the distant mineral map cost about 1.4 ms
in a busy frame. The existing `survey` pass reads four positions per
8 by 8 tile. Both coordinates are two modulo four. Its value depends
only on rock and its material tag. Keep recording all rock edits.
Schedule a refresh on a change at any of the four positions, including
the rear of a moving slab. Collect the change bits alongside the
existing shift plan. New worlds and the explicit pass exercise still
refresh the map. A sleeping view retains pending edits.

Cases 398 and 399 drop a two-row, twenty-cell slab across horizontal
and vertical tile boundaries. The upper row contains three kinds of
tagged rock. Verify each layer after the move, one collapse and the
return of all ten displaced water cells to the rear in the wet case.

All 87 cases passed over 2,399 steps, followed by both storm pairs
and four refill pairs. Across the remaining 25,744 steps, all 192
fields at each step exactly matched the preceding build. That includes
the full queue reductions. Both 2,100-step cutoff runs finished with
624,028 units of water. A separate 780-frame memory probe sampled
1,032,753,152 bytes of dedicated usage and 30,343,168 of shared usage
at the peak reported by Windows. The process working set peaked at
239,271,936 bytes.

| Scripted steps with drawing | Frames | GPU median ms | p95 | p99 |
|---|---:|---:|---:|---:|
| Storm | 4,320 | 14.279 | 16.361 | 17.451 |
| Repeated pours | 4,320 | 13.790 | 15.693 | 17.067 |
| Mixed | 2,160 | 13.008 | 14.216 | 14.848 |

The storm's median graphics time fell from 3.675 to 2.511 ms.
One live storm passed at 60.012 ticks/s with 15.976 ms p95 and
17.149 ms p99. One live painting run **failed** the time clamp
check. Its 59.979 ticks/s, 15.407 ms p95 and 17.109 ms p99 alone
do not qualify it. At frame 2,225 the host attempt took 78,028 µs.
Fence wait, acquisition, recording, submit and present accounted
for 1,105 µs. GPU execution was 14,215 µs. The next packet observed
78,069 µs, clamped 28,069 µs and advanced three steps. The remaining
host interval includes collection of retired reports and queries,
synchronous sample output and any scheduling delay. Those costs
were not individually timed. No display reset or power transition
was recorded. Keep the 50 ms packet cap and reject any steady trial
that hits it. The release series captures output in memory and checks
all samples after each process exits.

The integrated source inventory was
`a692278ec3c651d5f5dd7a5bddc34824a207150bc3e14cd154eb8fd543988171`.
The portable reference passed the independent replay of 11 workloads,
8,160 steps and 134 gameplay checkpoints. All 3,984 startup and frame
decision outcomes were covered. Device checks passed all 8,182,819
finite cases, the material suite, the 61 gameplay checks, eight
reference seeds and the lifecycle probe. For 28 scenarios and 5,695
steps per variant, all 192 fields repeated exactly at transport widths
64, 128 and 256. The 64-lane run included drawing. The installed preview
passed another 22 checks with all 6,815 records reproduced. First launch
at the new path prepared the pipelines in about 72.5 seconds. A warm
launch took about 0.4 seconds.

The following short probes used a larger allocation with the same
rules. The first 644 observations at 81,920 matched the regular build
exactly. Each column excludes the first frame. In the fed mixture
each step serviced its entire cap, up to 131,072 tiles. The separate
full-interior load began with 1,044,484 eligible tiles.

| Load | Cap | Steps | GPU p95 ms | Million positions/s |
|---|---:|---:|---:|---:|
| Mixed | 81,920 | 719 | 13.869 | 336.08 |
| Mixed | 90,112 | 719 | 14.760 | 365.48 |
| Mixed | 98,304 | 719 | 14.643 | 393.25 |
| Mixed | 106,496 | 719 | 15.111 | 421.89 |
| Mixed | 114,688 | 719 | 15.277 | 479.08 |
| Mixed | 122,880 | 719 | 15.785 | 493.62 |
| Mixed | 131,072 | 719 | 16.282 | 511.10 |
| Full interior | 81,920 | 95 | 10.006 | 508.45 |
| Full interior | 131,072 | 95 | 12.674 | 645.31 |
| Full interior | 163,840 | 95 | 15.029 | 701.34 |
| Full interior | 184,320 | 95 | 15.896 | 737.92 |
| Full interior | 196,608 | 95 | 16.562 | 756.49 |
| Full interior | 229,376 | 95 | 18.373 | 798.81 |
| Full interior | 262,144 | 95 | 20.219 | 831.00 |

These are scripted runs with drawing, without a real-time clock.
The largest full-interior sweep exceeded 629 million positions/s
while missing the frame limit. Neither the highest passing short
sweep nor the raw peak establishes sustained performance.
