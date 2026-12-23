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

Build different transport group sizes in fresh directories using the
same pinned Trame checkout. Each compiler invocation needs its own
serial use of the target directory.

```powershell
node Ember/bench/workgroup.mjs Shape128 128
node Ember/bench/workgroup.mjs Shape256 256
node Trame/tools/tramec-device.mjs Shape128 Group128.exe play
node Trame/tools/tramec-device.mjs Shape256 Group256.exe play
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
