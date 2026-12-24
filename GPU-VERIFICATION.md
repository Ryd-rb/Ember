# GPU verification

The GPU player uses [play.trame](play.trame), movement rule 13 and
Trame `79a5362874dedf732e85b72ecbc31013fb75aef7`. The [default entry](main.trame)
remains the CPU reference during qualification. Use the same Trame
revision for both. [Build instructions](README.trame) include the
toolchain, compiler checkout and original CPU workload sums.

The [previous development record](https://github.com/Ryd-rb/Ember/blob/9c7241bd795e24a8d2637b3d4ab3e2938337adfa/GPU-VERIFICATION.md)
preserves the original measurements, acceptance criteria, alternatives,
earlier build pins and failures. The old player, the isolated material
trial and the integrated player have different measurement scopes.
The release criteria are in [GPU-DESIGN.md](GPU-DESIGN.md).

## Test system

We used 64-bit Windows release builds, locked offline Cargo, Rust 1.98.1
MSVC, Node 24.22.3 and spirv-val v2026.3. The test machine has an AMD Ryzen AI
Z2 Extreme, 8 cores and 16 threads, 24 GiB of Micron memory configured at 8000,
and a Radeon 890M integrated GPU. The power plan at baseline was Turbo. Vulkan reported API
1.4.355, AMD proprietary driver 26.20.15.05 LLPC, graphics + compute + transfer
on a single queue, 64 timestamp bits, 10 ns per tick, synchronization2, dynamic
rendering and shaderInt64. Limits reported by vulkaninfo included 32768 bytes
of workgroup memory, 1024 invocations, 1024 on each local axis, group counts
4294967295 × 65535 × 65535, a storage range of 4294967295 bytes and subgroup
sizes 32–64. The device-local heap reported 11316887552 bytes and an initial
budget of 10751042560 bytes. Budgets change with concurrent use. Heap sizes
are not additive dedicated VRAM on this machine.

## Reproduce the checks

Use a Windows x64 release build and the exact Trame checkout in
[README.trame](README.trame). Start beside the two repositories.
Build once into unused filenames outside both. Run each command
separately. Install the Vulkan SDK and validation layers for the checks.

```powershell
node Trame/tools/tramec-device.mjs Ember Ember.exe play
node Ember/bench/world.mjs ./Ember.exe
node Trame/tools/tramec-device.mjs Ember Laws.exe finite
./Laws.exe --probe 3 --workload --seed 6221105 --case 0 --validation --samples
node Trame/tools/tramec-device.mjs Ember Material.exe device
node Ember/bench/material.mjs validate ./Material.exe
node Trame/tools/tramec-device.mjs Ember Fixtures.exe fixtures
./Fixtures.exe --probe 3 --workload --seed 6221105 --case 0 --validation --samples --fast-compile
node Ember/bench/workgroup.mjs Trame Conditions.exe trials
node Ember/bench/world.mjs ./Conditions.exe trials
node Ember/bench/workgroup.mjs Trame Half.exe 128
node Ember/bench/workgroup.mjs Trame Wide.exe 256
node Ember/bench/continuation.mjs ./Ember.exe ./Half.exe ./Wide.exe
```

The finite suite covers 8,182,819 cases. The gameplay suite must end
with report prefix `0 0 61 3 0 0 0`. Use the compilation hint only for
probes. The variant builder temporarily installs its graph and helper
units beside the sources and verifies their contents before
removing them. The 64-, 128- and 256-lane variants change the transport shape.

Build the reference independently with
`node Trame/tools/tramec-surface.mjs Ember Reference.exe --portable`.
This retains the original CPU expectations and independent replay.
The earlier CPU service and transfer comparators use their own pin.

```powershell
node Ember/bench/probe.mjs seed Reference.exe ./Ember.exe
node Ember/bench/probe.mjs behavior Reference.exe ./Ember.exe
node Ember/bench/probe.mjs tasks Reference.exe ./Ember.exe
node Ember/bench/pace.mjs --series ./Ember.exe
node Ember/bench/workgroup.mjs Trame Scale.exe scale
```

Time only one build at once, on AC power, after all compilation and
validation processes have exited. The live series renders 1920×1080.
Each trial warms for at least 10 seconds, then measures the first 60
seconds of retirement intervals. Trial two reverses workload order.
Use `--probe N --case MODE --seed 6221105 --frame-times --samples` to
inspect a single run. In this mode one frame can have zero, one or
several ticks. Adding `--workload` instead injects scripted time. Keep
that flag, individual kernel timestamps, validation, compute-only mode
and the compilation hint out of real-time runs.

Use `--case 273098304` with the scale build to repeat the mixture at
98,304 tiles. A scale case is a million times the workload number plus
the cap. The large buffers cover up to 262,144 tiles. The separate
full activation exercise uses case 39 with scripted time. A throughput
measurement includes only distinct eligible tiles serviced each tick.
A tile contributes 64 positions, including static positions inside
that tile. Accepted transfers, swaps, pressure and mass accounting
measure physical progress separately.

## Frozen CPU behavior and scheduling

These are the original rules at Ember
`4add8a3cecd0c629e8f70b22865b773b0d3f3c21`. The GPU runs at 60 or 15
units per microsecond, with a legacy check of the old rate.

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
The original CPU build reports 797 functions. Its 14 finite predicates pass over
8182819 cases and 939087111 UM-S ticks. The independent source evaluation
counts 1285557995 work units. The installed gameplay check passes for seed
6221105. The original shader audit covers 102 functions and 32 entry points.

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

### Recreate the original comparison

Start with full Git history for both repositories. Use a fresh
PowerShell process and unused output names. The original programs
are independent of the rollback reference, which also includes later
checks. The `service` build adds a configurable cap and fixed loads.
The `transfers` build instruments the original exchange. Do not time
the counter build or treat these diagnostic compilations as a replay.

```powershell
git -C Ember worktree add --detach ../Original 4add8a3cecd0c629e8f70b22865b773b0d3f3c21
git -C Trame worktree add --detach ../Pinned 45f93d298d19da2d791d1561b368db4a3932c423
cargo fetch --manifest-path Pinned/bootstrap/surface/Cargo.toml --locked
node Pinned/tools/tramec-surface.mjs Original Original.exe --portable
node Ember/bench/reference.mjs service service
node Ember/bench/reference.mjs transfers transfers
foreach ($variant in 'service','transfers') {
  $env:TRAME_APP = (Resolve-Path $variant).Path
  $env:TRAME_SOURCE_ID = $variant
  cargo build --manifest-path Pinned/bootstrap/surface/Cargo.toml --release --locked --offline --bin trame-player --target-dir "Pinned/.trame-build/$variant"
}
Remove-Item Env:TRAME_APP, Env:TRAME_SOURCE_ID
$bin = 'Pinned/.trame-build'
node Ember/bench/probe.mjs observe Original.exe "$bin/service/release/trame-player.exe" "$bin/transfers/release/trame-player.exe"
node Ember/bench/probe.mjs time Original.exe "$bin/service/release/trame-player.exe" "$bin/transfers/release/trame-player.exe"
```

At the original 8,192-tile ceiling, a step can traverse at most
524,288 positions. The 60 Hz ceiling would be 31,457,280 per second.
At 120 Hz it was 62,914,560. With seed 6221105 the original portable
workloads 0 to 3 took 3.005, 9.857, 0.648 and 0.606 ms per step at
the median over 720 calls. At a tenfold cap the two 48-step dense
loads cost 46.612 ms and 63.605 ms at the median before rendering.
The equal-budget comparison below uses committed movement as its
finish line.

### CPU comparison

The portable service and transfer comparators use the unchanged materials
at the original Git revision with a configurable tile cap. The tuned service
uses the same source. Set `CARGO_INCREMENTAL=0`, `CARGO_BUILD_JOBS=1` and
`TRAME_SOURCE_ID=service`. Use the absolute service path for `TRAME_APP`.
Build into a separate `.trame-build/service-native` target with
`-C target-cpu=native -C profile-generate=DIR` in the Rust flags.
Use absolute paths and separate profile files. Run
`--profile N --seed 6221105 --case ID` for each training input.

| Steps | Service cases |
|---:|---|
| 360 | 8192, 1008192, 2008192, 3008192 |
| 128 | 33008192, 34008192 |
| 64 | 33081920, 34081920 |

Merge the eight outputs with the Rust toolchain's `llvm-profdata merge`.
Replace `profile-generate` with `profile-use` pointing to the merged file.
The measurement uses the optimized executable with instrumentation removed.
The merged profile had SHA-256
`2b69b2e264ec12c313236c5180ccbbe19e9fdf5d0b608126cc56ab4befb61e23`.
All eight training sums matched. Step sequences matched the portable
service on the four original activity workloads at 720 ticks and on
both transfer workloads at five caps from 4,096 to 81,920.

Use the current player as `Ember.exe`. Use `SERVICE`, `TRANSFERS` and
`TUNED` below for the three paths to `release/trame-player.exe`.

```powershell
node Ember/bench/probe.mjs race Ember.exe SERVICE TRANSFERS
node Ember/bench/probe.mjs race Ember.exe TUNED TRANSFERS
node Ember/bench/probe.mjs sustained Ember.exe SERVICE TRANSFERS TUNED
```

The counter build locates the first CPU tick reaching three million
and thirty million transfers. Uninstrumented builds run those tick
counts. The GPU counts accepted movement and pressure exchanges,
subtracts absorptions and omits the other ordered moves. GPU time
starts at first submission after pipeline preparation and ends at
observed retirement. CPU process time includes startup. The lower
bound uses only half of the CPU calls at the measured median, rounded
down and reduced by one microsecond per call. The sustained comparison
requires at least ten seconds of warmup and a further sixty seconds
of measured work by that lower bound. Three paired rounds alternate
order. For each device the 60 Hz comparison also charges at least one
tick period for every tick to target.

## Current device graph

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

[Material service](reactions.trame) walks a rotating list of eligible
tiles. A tile must have residual heat or a movable occupant. Within
the first 81,920 tiles, reserve up to 1,024 ordered reactions. Heat
costs one unit in addition to the marked particles. Carry a tile
if its ordered work would exceed the remaining allowance. Continue
servicing later tiles that need only independent movement. Deferred
tiles stay awake. Restart at the first deferred position. Service
credit covers the 64 distinct positions in each finished tile.

Use a 10×10 neighborhood to classify reactions on an 8×8 tile.
Check the classification against individual reads during validation.
A sealed drop or cooling-free melt with no possible motion can take
its stamp directly while the tile is still asleep in the next bank.
A change to a neighboring cell wakes the tile and invalidates the
shortcut. Keep the original cap, contact order and delayed wakes.

The player keeps one 32-bit motion key with six velocity bits for each
cell. A stripe of 2,048 cells expires per tick.
The sweep takes 32,768 ticks against a key period of 33,554,432 ticks.
Case 80 crosses that period and checks expiry, live velocity and mass.
Motion keys and arbitration claims follow the terrain's tile order.

[Transport](transport.trame) runs four rounds on a packed list of
sources. Each participant proposes one move. A deterministic priority
claims the endpoints and intervening path. The winning transactions
compose disjoint byte changes by atomic XOR. Each moved or displaced
particle takes at most one turn. Rejected proposals can try again.
The last loser wakes its tile for the next tick. A retry earns no
service credit.

[Pressure](pressure.trame) searches up to 384 ordinary or 1,536
conduit cells and walks each shore up to 160 columns. Each inlet
gets a private workgroup search. Four masks and ranks within those
masks preserve breadth-first order. Stop the batch at point 127 to
check the conduit criterion. Tag both local hash tables with the
upper 15 bits of each position. The primary slot determines the low
column bits directly. The second uses an odd column stride and can
also distinguish the remaining 11 bits. A double collision falls
back to the original search with exact membership.

Record inspected positions in a 64×64 wrapping bit map. A separate
check includes the intake tile and its boundary. Mark the maximum
read distance. Earlier departures and arrivals can invalidate the
forecast. A map alias can only cause an extra search. Reuse the
claim buffer to predict the effect of discharges in request order.
Recheck from the earliest changed inlet. After 26 refinement rounds,
resolve any outstanding dependency in order. Disjoint transfers and
vacancy refills can commit in parallel. Apply plant release, plant
storage and jet impulses in order. Tight wet storage forces ordered
evaluation. Validation checks against the original outlet, source and
jet selection.

[Support](anchors.trame) snapshots the pending queue and prepares
contact graphs for up to twelve tiles. Only a fixed result can skip
[the ordered solver](rubble.trame). A search predicting motion,
leaving the patch or crossing a direction boundary falls back to
the original algorithm. The search limit is 4,096 members.

The local contact graph spans 256×256 cells. It stores exact
contact and substrate information and records how far each proof
read. A cached result requires the matching tile and matching data
through that extent. A movement invalidates nearby candidates out to
209 cells per axis including the 80-step substrate search. A single
fixed search can cover subsequent starts in its component. Cases 71
and 78 keep the smaller test boundary. Case 79 forces cache collisions
and checks a distant contact that alternates between present and
absent across 200 steps. All three compare against the ordered solver.

The sky target stays valid until the seed or viewport changes or
the target needs rebuilding. The distant rock survey reads four
positions per tile. Track edits and refresh on changes that affect
a sample, including the rear of a moving slab. Cases 398 and 399
drop a two-row, twenty-cell slab across horizontal and vertical
tile boundaries. Verify the three rock tags, one collapse and in
the wet case the return of ten displaced water cells to the rear.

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

## What the device checks

Seed expansion compares eight seeds, including both signed extremes.
Each test observes two independent reductions of the terrain, state,
queues and flooded plants, plus wet pages and generation counts.
Regeneration clears the previous generation before accepting more
edits. Exact report comparisons cover gameplay, simulation state,
motion and continuation. A reduction alone cannot prove state identity.

Cases 66 and 67 retain the previous clock and wrap checks. Cases 68
and 69 cover both new rates, input, menus, pause, resizing, sleep,
reset and elapsed-time loss. Case 65 audits movement, pressure and
support decisions. Case 32 checks seven reservoirs, cloud counts, wet
page ownership and the backing. Case 70 checks the four backing codes,
support, release and foreground edits. Cases 93 and 94 take a water
census after each external edit and compare every reservoir at tick
end. The separate trial executable checks simultaneous claims, blocked
corners, intermediate vacancies, flooded stems, jets, cooling,
ignition, expiration and invalidated structural predictions.

For the repeated storms, compare the masked brush with ten direct
pours. Compare pressure forecasts with ordered transfers. A movement
can refill an earlier vacancy but cannot eject the same gas twice.
For each round, the next mask must be a subset of the previous one.
Every retry reconciles with an enqueued source.

World activity is reported separately from volume throughput. The
ordinary workload reports scheduled and inactive tiles in words 191
and 190. The difference equals service plus deferrals. The continuous
supply workloads use those words for sand and water moves. Each source
and sink has its own ledger. When the feed stops, check the combined
mass of terrain, reservoirs and discharge. The structural trial checks
the entire sequence of landed blocks. The settlement trial tracks
population, households, inventories, cargo, excavation and work.
The four low bits of word 92 record the kinds of items made so far,
in order from tools to bows, arrows and spears.

Checks render the normal passes and use bounded simulation and device
contracts. The lifecycle probe exercises zero extents, restoration,
two target rebuilds and unavailable device capabilities and resources.
No automated image tests or readbacks of the rendered output were used.
Manual visual review remains unrecorded.

### Sustained load

Cases 72 and 73 add dry or mixed flow to a populated planet. Four
triangular chutes outside the planet contain 1,792 stationary baffles.
There are 2,044 inlet positions per row. The grain supply runs every
fourth step and the mixed case adds water each step. The ledger counts
what actually enters and leaves. Cases 74 and 75 also audit inventories
each step. Cases 76 and 77 stop feeding at step 300. The ordinary player
has no external supply.

### Moving water and interior currents

Rules 9 through 11 keep the packed particles and the existing connected
pressure search. A particle owns its material, heat and any submerged
plant. A velocity is a direction and a speed on a cell, valid for one
generation. A group can move without copying all of its interior bytes.

* At a free edge, three or more layers of water behind the front can
  drive a group. Check the head for lateral transfers. Accept up to
  32 particles falling or 64 moving sideways. Require a wide opening
  for the last 16 of a long row. Every member must be plain water
  with no submerged plant, in the selected tile prefix and the current
  movement mask, with its turn unspent. Reconstruct the rank from
  the cursor and population scans. An obstruction ends the row.
* Reserve every position from the tail to the destination. A front
  can advance up to four positions, or up to eight when the column
  is deep and the row at least eight long. A win updates the vacated
  and newly occupied bytes, motion, wakes and affected supports. Count
  one transaction and no extra serviced tiles. A one-cell shift loses
  the pressure boost. A single droplet still uses its seeded direction.
* Confined jets can rise. At an exposed ledge, defer pumping upward
  above water already draining beside or below it. Record every extra
  read in the pressure witness mask. A changed edge can invalidate the
  forecast. Recheck a stale decision in order and wake a deferred inlet.

Rule 11 adds a small particle approximation to two Navier–Stokes terms
in driven water. It uses [Müller et al.](https://cgl.ethz.ch/Downloads/Publications/Papers/2003/Mue03b/Mue03b.pdf)
for the symmetric pressure force, viscous velocity differences and
smoothing kernels. The following reduction is specific to Ember.

1. Gather the old velocities of a 12×12 patch for each 8×8 tile.
   Use unit reference mass and density and a radius of two cells.
   An absent particle contributes nothing. Omit a diagonal pair
   if both intervening positions are dry. Predict compression on
   the inner 10×10 patch by summing the approach speed dotted with
   the displacement, times the gradient weight (4 − r²)². Clamp
   expansion to zero. This linearized density change gives the local
   pressure in game units.
2. For each of the 64 centers, subtract the weighted displacement
   times the sum of the two pressures divided by 1,024. Add the
   neighbor velocity minus the center velocity weighted by 5/128
   on an edge or 3/128 across a diagonal, approximating a viscosity
   Laplacian proportional to 2 − r. Use integer arithmetic and
   quantize to eight directions and speeds up to four. Apply this
   impulse near fast driven water. Gravity, collisions and free
   flight still use the movement pass. There is no global pressure
   solve or continuous incompressibility guarantee.
3. Each lane owns its answer. Sixteen lanes pack four answers each
   into a separate tail of the existing plan buffer, 5 MiB at the
   normal budget. A full ring of water can skip its first proposal.
   A group may carry that particle, or a retry can use a new vacancy.
   Retain unspent strong currents in broad water and damp every fourth
   tick. Wake a tile with retained motion. The velocity calculation
   has no competing writers. Tile flags and collision claims still
   need synchronization.
4. On the last retry, a disjoint 4×4 block of eligible unclaimed
   particles can carry a local turn. Use the signed moment of perimeter
   velocities about the center. A passing stream can also supply
   tangential shear relative to the moving block. Require at least
   36 units of moment in doubled coordinates and 12 units of energy.
   Rotate the twelve perimeter velocities and let old turns die on
   staggered sixteen-tick boundaries. The block cannot carry a large
   vortex intact through a lake.

Up to 3,072 glints from accepted movement fit at state words 259072
through 262143. Keep a deterministic maximum on collision. Draw after
the original 2,048 kelp instances. An omitted glint changes no gameplay.

Cases 400–407 check the two banks feeding a 32×64 shaft, a lid, a
dam break, a baffle, calm water, a deeper drop and two other radial
orientations. Count the middle sixteen columns separately. Check every
wall and material census per step. Check all twelve directional stamps
for a turn. Cases 410–415 and 419–428 isolate signed shear, damping,
translation, pressure, diagonal isolation, cross-tile flow, deep and
shallow groups, confined jets, draining ledges and an insulated wake.

### Parallel checks at a shoreline

Once a connected search reaches 384 water cells with at least twelve
open edges and no deeper outlet, walk the shoreline. Lanes 0 and 64
start at the same crest. Each examines up to 160 columns. They keep
separate records of the highest source, lowest opening, radius and
positions read. Combine both read masks and take the larger radius.
Keep an existing candidate on equal potential. That preserves the
order of the original walk from the crest, then left, then right.
The ordered correction still walks both sides in sequence. A forecast
of a departure distinguishes open air, an exposed stem and returning
gas when testing for an unsupported jet.

The pressure pass uses 7,978 shared words per group, or 31,912
bytes. The first result reuses a collision slot after the search.
The second begins above the table. The witness map may signal a
false conflict, which costs another search. The result is checked
against the direct search in the pressure trials.

For particle scheduling, total the number of sources per 256 tiles.
A single atomic sum per nonempty page determines the dispatch size.
Each page reads the counts of earlier pages and computes its own
base. Arrival order does not affect a source rank. The device audit
checks each rank against the preceding rank and population. It also
checks the last offset against the number launched and each particle
against the original mask.

Cases 408 and 409 use a 193-column pool with 1,480 and 1,458 water
particles respectively. One ties both sources and both outlets.
The other raises the right bank and lowers the opening on that side.
Check the exact source and destination and one discharge. Cases
416–418 exercise spills through air and leaves, preservation of a
submerged stem, and an adjacent dry soil cell.

### The shaft and the return wave

The shaft starts empty with 6,096 water particles on the two banks.
The first three measurements are ticks to fill. The next two count
particles in the shaft and in its center half after half a second at
60 Hz. The final column is the standard deviation of water heights
above the mouth in cells at tick 120.

| Orientation | Build | Half | 90% | Full | All at 30 | Center at 30 | Spread |
|---|---|---:|---:|---:|---:|---:|---:|
| North | Mica | 112 | 184 | 213 | 181 | 8 | 15.36 |
| North | Tide | 48 | 88 | 99 | 676 | 350 | 3.97 |
| North | Eddy | 42 | 82 | 95 | 786 | 387 | 3.02 |
| North | Vent | 52 | 89 | 100 | 593 | 269 | 5.07 |
| South | Mica | 117 | 189 | 217 | 174 | 11 | 14.97 |
| South | Tide | 46 | 86 | 98 | 672 | 354 | 5.98 |
| South | Eddy | 41 | 82 | 94 | 791 | 387 | 4.39 |
| South | Vent | 51 | 92 | 107 | 584 | 287 | 6.00 |
| East | Mica | 169 | >240 | >240 | 155 | 11 | 19.71 |
| East | Tide | 48 | 98 | 124 | 622 | 300 | 10.85 |
| East | Eddy | 44 | 81 | 92 | 725 | 341 | 7.11 |
| East | Vent | 49 | 97 | 118 | 604 | 275 | 9.58 |

The widest occupied row eight cells down the north shaft in the
first 30 steps was 4 in Mica, 16 in Tide, 18 in Eddy and 11 in Vent.
The sealed tube stayed empty.
The dam test begins with 3,800 more particles on the left. Tide reached
338 more on the right at tick 50. Eddy reached 764 at tick 45.
Both returned to 24 more on the right. Vent reached 374 at tick 49
and returned to 26. The obstacle test saw 39 turns in 27 steps in
Tide, 19 in 16 steps in Eddy and 43 in 18 steps in Vent. Each turn
counts a block and a step, so one eddy can count more than once.
Calm water had no accepted motion.

Tide missed the original town timing. Tools arrived at 524 and no
spear by 720. Restricting surface deflection to driven water restored
the original steps of 392 and 559. An early pressure trial missed
the catch at 882 and another raised the peak in case 87 from 46 to
47. Eddy passed both. Its five material releases kept the original
peaks of 46, 58, 46, 126 and 62. Thresholds took 185, 16, 193, 257
and 36 ticks against 305, 16, 306, 392 and 36 in Mica.

### Heat and confined water

Rule 12 adds heating from the permanent rock behind the excavation.
It does not add water, lava, ore or other material to that layer.
A generated backing with radius below 2,840 cells supplies heat.
The bands at 2,840, 2,730, 2,520, 2,350, 2,130 and 1,900 give targets
of 6, 8, 10, 12, 14 and 15 on the existing four-bit heat scale.
A unit represents about 25 °C at boiling temperatures. The final band
represents temperatures above the critical point. Heat enters at
two, four or eight units per tick. Contact with lava and hot ground
still uses the existing quench and conduction paths.

Use the [IAPWS boiling curve](https://iapws.org/faqs/faq1). The six
pressure thresholds in kPa are 101, 476, 1,555, 3,976, 8,588 and
16,529, plus 22,064 at the critical point. The pressure estimate
starts at 101 kPa. Add 320 per connected overlying water cell for
up to twelve cells. Four rays of eight cells each count accessible
gas space and steam. A solid or liquid stops that ray. Add the
fraction occupied by steam times 40,000 + 3,000 × heat. These scales
are gameplay choices. The estimate is local and can miss space
around a bend until vapor moves there.

A particle can flash when it has room and the pressure lies below
the temperature threshold. Flashing costs five heat units, four in
hotter water and two near the critical band, following the trend
of the [NIST enthalpy data](https://www.nist.gov/system/files/documents/srd/NISTIR5078-Tab1.pdf).
A sealed core pocket can hold dense fluid in the highest heat code.
This is a supercritical approximation using the water carrier.
It does not predict actual planet-core phases, enthalpy or fracture.

Compute changes from the same material snapshot. Commit one delta per
particle after a barrier, retaining any plant underneath and waking
neighbors on phase change. A rising plume can cross up to four clear
cells in a single reserved move. Real steam parcels remain in the
inventory. Nearby open space can show vapor without gaining mass.
A cold parcel condenses in place unless it reaches sea level and
has a clear outward path to the sky. Neither moving steam nor a pore
vent can pass between sealed diagonal corners. To replace steam or
quench lava with a brush under rock, the displaced vapor needs room.
Trapped pore water stays in the sediment until the vent opens. The
brush check covers a diagonal vent blocked by two rocks and reopened
by lifting one. External edits and weather use separate ledgers.

Cases 430–437 compare a tall cold cave, identical sealed and newly
opened chambers, hot and warm headspaces, free release and a control
without a heat source. Count all water reservoirs every step. A fully
packed 28-particle pocket reached the dense state on the second tick.
Opening it at tick 33 flashed four particles immediately. All 28
entered the space above the plug by tick 50. The sealed warm chamber
kept ten liquid and six vapor particles from tick 13 to tick 256.
In the hot chamber seven dense and nine vapor particles remained
through tick 192.

### Unsupported sheets, rule 13

A water stroke in Eddy could eject a thin line of particles into the
sky. Two rows moving together could count each other as support in
empty space. At a speed of four, another fast particle behind them
then allowed a six-cell step every tick. On a round planet a straight
path can climb even while the map height stays constant.

The reproduction starts with two rows of 24 water particles and no
ground. In 64 ticks both rows advanced 384 cells with no drop. From
the northeast position they gained about 200 cells of altitude.
After a separate 16-tick stroke above the north pole, six particles
were still at launch height on tick 64. One reached a lateral offset
of 446 by tick 112. The first correction stopped both cases. In a
thicker sheet the leading edge still gained about 20 cells over its
original height in seven ticks, above the 18-cell allowance.

Apply gravity to an exposed lower edge. A strong current can carry
a sheet past a lip only if the water stays connected to a real ledge
within one step of the old velocity. Require a clear surface and the
same speed and direction in both rows back to the ledge. When a
six-cell advance would climb more than about one cell, disable
both the launch and extra thrust from the rear. Pressure jets still
use their original calculation.

Cases 440–457 check the two- and eight-row packets, brush strokes at
four orientations, a rising jet and a shelf or a single support at
varying distances. A slow top layer or a rock above the film breaks
the launch condition. Count the actual air positions under each new
stroke to verify the water source.
Measure radial distance at accepted destinations and in a strip
around the release. A valid upward launch reaches heights of 4, 7,
9, 10, 9, 7, 4 and 0 in the first eight steps.

Giving all long lateral moves priority over falling drops made the
north bank uneven. Its standard deviation was 10.04 cells at tick
240. Giving that priority to all long moves over air still left a
6.20-cell spread on the east side. Reserve the higher priority for
the thin launch or the original broad pressure front. Require spreads
at most 12 and 3 cells at ticks 120 and 240 in all three orientations.

The northeast two-row packet gained at most 1.44 cells. The thicker
one gained 7.21. By tick 64, the north brush left no water at launch
height. Its furthest accepted horizontal destination on tick 112
was 37 cells from the stroke center.

## Vent results on 24 December

The shaft comparisons use the same chamber and seed 6221105.
Flight and thermal trials use seed 963 in their isolated chambers.
The player under test had SHA-256
`d4b593fbf22b39f2837182fc907be13692660d7ada8995d229cee940d6212d98`.
Its 64-file source inventory had SHA-256
`1895b00c0b85453fb6c2ac3f18e31129984439a299b36081d460e6afc0bf1616`.

The portable CPU run passed all 11 workloads, 8,160 steps and 134
gameplay checkpoints. Its independent replay exercised 4,000 of
4,000 startup and frame decision outcomes. An intermediate change
to the slide predicate had left an outcome untested. Vent restores
the original decision and adds checks for brush steam and pores.

The pressure, flight, wave, heat and gameplay runs passed on 10,266
steps. The busy town made tools at 392 and spears at 559 with 383
residents at 720. Fishing occurred at 882. The five material releases
preserved peak heights of 46, 58, 46, 126 and 62. The thresholds
took 196, 16, 206, 243 and 36 ticks. All 142 trial cases passed
on 6,455 steps, plus six paired runs. Both 2,100-step cutoff tests
ended with 624,028 units accounted for.

The GPU matched eight starting seeds and passed 8,182,819 finite
cases, the material suite and 61 gameplay scenarios. An earlier
diagnostic graph omitted the backing allocation. The added rock
read went beyond the buffer. With the full
allocation, all four diagnostic graphs ran without a reported
device fault. The resize and restore test reproduced the uninterrupted
112-step run. All 192 fields repeated at each of 5,695 steps across
28 scenarios for 64, 128 and 256 lanes. The first run included
rendering. The two alternate shapes used compute only.

A separate 780-frame validation run sampled Windows process memory
52 times. Peak dedicated and shared counts were 1,037,996,032 and
30,343,168 bytes. Peak working set and private bytes were 244,744,192
and 1,192,062,976. These counters can overlap. At its installed path
the preview reproduced 6,815 records across 22 launch checks, all 192
fields each time. The first launch prepared the Vulkan pipelines in
about 90 seconds. A warm launch took 0.56 seconds. Separate compiler
work was active. These checks cover operation and repeatability.

## Earlier failures and remaining release checks

Case 322 on the 23 December experimental trial build stopped
making progress in Vulkan. Windows recorded a display timeout and a later forced reboot.
Access to the dumps was denied, so the exact failing instruction is
unknown. Keep large probes bounded and split across dispatches.
The affected build had SHA-256
`a22c1c7447ea050665bd756ff2d181382e2b5edeb806bfc88500048e379eab68`.
Do not retry that executable.

Mica completed a live flood minute at 60.012 ticks/s with a GPU frame
p95 of 15.976 ms. A painting minute **failed**. Even with 15.407 ms
p95, one frame delivered 78,069 µs to the clock and lost 28,069 µs at
the 50 ms cap. The GPU executed that frame in 14.215 ms. The host
delay was outside the measured wait, acquire, record, submit and
present calls. The relative contributions of scheduling, query
collection and writing diagnostic output remain unknown. A separate
long CPU comparison overlapped another build. Exclude its timings.

Vent still needs quiet timing, review of physical progress against the
tuned CPU, the alternating live series and verification of the final
entry point. A faster shaft, a successful launch or a repeatable
simulation alone cannot pass the release gate.
