# GPU verification

[main.trame](main.trame) is the only player graph. It uses movement
rule 14, sealed-corner heat and gas checks, and Trame
`44e8e825cbd0649bea3ab41d3df9ed9de9700bcc`. The host collects input,
submits work and presents the result. It cannot run the world on the CPU.
[Build instructions](README.trame) include the toolchain and historical
CPU workload sums. Check out the sources with the project LF attributes:
the compiler fingerprints the bytes of every top-level Trame file.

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
node Trame/tools/tramec-device.mjs Ember Ember.exe
node Ember/bench/world.mjs ./Ember.exe
node Ember/bench/world.mjs ./Ember.exe rift
node Trame/tools/tramec-device.mjs Ember Laws.exe finite
./Laws.exe --probe 3 --workload --seed 6221105 --case 0 --validation --samples
node Trame/tools/tramec-device.mjs Ember Material.exe device
node Ember/bench/material.mjs validate ./Material.exe
node Trame/tools/tramec-device.mjs Ember Fixtures.exe fixtures
./Fixtures.exe --probe 3 --workload --seed 6221105 --case 0 --validation --samples --fast-compile
node Ember/bench/workgroup.mjs Trame Conditions.exe trials
node Ember/bench/world.mjs ./Conditions.exe trials
node Ember/bench/pace.mjs --water ./Conditions.exe
node Ember/bench/workgroup.mjs Trame Half.exe 128
node Ember/bench/workgroup.mjs Trame Wide.exe 256
node Ember/bench/continuation.mjs ./Ember.exe ./Half.exe ./Wide.exe
```

The finite suite covers 8,182,819 cases. The gameplay suite must end
with report prefix `0 0 61 3 0 0 0`. Use the compilation hint only for
probes. The variant builder temporarily installs its graph and helper
units beside the sources and verifies their contents before
removing them. The 64-, 128- and 256-lane variants change the transport shape.

The finite check graph imports the sequential planet setup in
[referenceSeed.trame](referenceSeed.trame). The device player instead
imports [requestSeed.trame](requestSeed.trame) and builds the world in
[formation.trame](formation.trame). Moving the five reference-only
setup functions left all 116 compute programs and the graphics module
byte-identical. The trial graph uses 1,023 of Trame’s 1,024 functions.

### Reference and rollback

For the last CPU-default tree use its original Trame revision,
`79a5362874dedf732e85b72ecbc31013fb75aef7`, with
Ember `7ad1a2d183fc8d2710f12e8b8cb8020572dfeb4f`. Build the reference from that
separate worktree, not from the current GPU sources. For rollback,
run Reference.exe, or build the previous GPU player from that same
tree using `node ReferenceTrame/tools/tramec-device.mjs Channel Channel.exe play`.
Keep the checkout unchanged until the replay and tests finish. The
older service and transfer comparators below use a different pin.

```powershell
git -C Ember worktree add --detach ../Channel 7ad1a2d183fc8d2710f12e8b8cb8020572dfeb4f
git -C Trame worktree add --detach ../ReferenceTrame 79a5362874dedf732e85b72ecbc31013fb75aef7
node ReferenceTrame/tools/tramec-surface.mjs Channel Reference.exe --portable
```

```powershell
node Ember/bench/probe.mjs seed Reference.exe ./Ember.exe
node Ember/bench/probe.mjs behavior Reference.exe ./Ember.exe
node Ember/bench/probe.mjs tasks Reference.exe ./Ember.exe
node Ember/bench/pace.mjs --series ./Ember.exe
node Ember/bench/workgroup.mjs Trame Scale.exe scale
node Ember/bench/world.mjs ./Scale.exe supply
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

To time two workloads across several quiet periods, append
`201 300 --next` after the player name. Save the output of this
first run. Repeat with `201 300 --next RUN1`, then with both prior
logs, and continue until six runs have finished. Use
`201 300 --join RUN1 RUN2 RUN3 RUN4 RUN5 RUN6` to check the series.
The order is 201, 300, 300, 201, 201, 300. For other selections use
the same pattern with their mode numbers. Each invocation measures
a complete minute after a fresh warmup. A fingerprint links the
player, both test scripts, the schedule and every preceding result.
A failed measurement still fails the series. Reject interference
separately. Repeat a contaminated run in place before continuing.

Use `--case 273098304` with the scale build to repeat the mixture at
98,304 tiles. A scale case is a million times the workload number plus
the cap. The large buffers cover up to 262,144 tiles. The separate
full activation exercise uses case 39 with scripted time. A throughput
measurement includes only distinct eligible tiles serviced each tick.
A tile contributes 64 positions, including static positions inside
that tile. Accepted transfers, swaps, pressure and mass accounting
measure physical progress separately.

## CPU baseline and acceptance

[The fixed reference rules and case inventory](https://github.com/Ryd-rb/Ember/blob/ed3c6945982b13088bf9ea75672788c98ade44e2/GPU-VERIFICATION.md#frozen-cpu-behavior-and-scheduling)
cover the CPU behavior at Ember `4add8a3cecd0c629e8f70b22865b773b0d3f3c21`.
Keep the original assertions for terrain, plants, pressures, actors,
trade, inventories, combat and controls. The original seed 6221105
starts with 624,028 water units across seven reservoirs. At a cap
of 8,192 the first four 720-step results are 1,737,604, 3,602,873,
492,819 and 730,560. Other seeds and expected sums are in README.trame.

[The motion criteria fixed before tuning](https://github.com/Ryd-rb/Ember/blob/ed3c6945982b13088bf9ea75672788c98ade44e2/GPU-VERIFICATION.md#motion-comparison-fixed-before-tuning)
use [stationary baffles](bench/load.trame) and 786,432 particles in
98,304 tiles. Case 33 is sand. Case 34 splits the initial load evenly
between sand and water. Both omit the jobs specific to a live planet.
The CPU comparison case is the workload number times a million plus
the cap. At 81,920 the first 48 ticks of the original engine give
30,787,940 and 30,940,742 transfers respectively. A swap counts once.
Compare time to the same cumulative targets. Preserve initial contents,
mass, stationary material and exclusive turns. Check repeatability
at alternate workgroup shapes. Changes in drainage, pile geometry,
travel and survival need separate review. A passing movement benchmark
alone cannot qualify the game.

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
node Ember/bench/probe.mjs present Original.exe Ember.exe
```

Each of the two long comparisons also accepts `--part N` for one complete
workload in one round. Use 1 through 6 in order, keep the full output of
each and run the same command with `--join LOG1 LOG2 LOG3 LOG4 LOG5 LOG6`.
The middle round reverses both workload and player order. Only the complete
set gets a verdict. The join checks fingerprints of the players and scripts,
the schedule, elapsed work and repeatable results. Check AC power and
competing jobs separately. A contaminated part has to be repeated before
moving on to the next part.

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

## Device graph

[The device plan](main.trame) links Trame simulation functions directly
into compute entries. Input is a bounded host packet. Creation and
regeneration expand the seed in dependency order. Separate device entries
prepare terrain, climate, trees, towns, fauna, underground habitats,
excavations and aquifers. A request to change planets resets queues,
motion history and clocks before accepting further tool edits.
The display reads the same resident storage that compute updates. An
interactive run uses the platform event stream. Probe cases inject their
own explicit test packets on the device.

Lighting and the survey both need four material bytes from
each tile. A compute pass packs those samples into one 4 MiB
buffer. On the first frame and on planet changes it refreshes
every tile. In between, it refreshes tiles from either activity
bank and tiles marked at any tick since the last frame. This
last set costs 128 KiB. It includes tiles filtered out of the
service queue, since an edit might have removed the last moving
material. Each mask word has a single owner when it is cleared.
The two passes still evaluate their own lighting and geology.

The transport test builds also remember the previous 16,777,216
packed material words. Before the sample update, a change within
one planet must belong to a marked tile. Fault bit 1,048,576
signals a missed update. This checks simulation data. The extra
64 MiB stays out of the player.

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
check the conduit criterion. Resolve a primary collision with a
backup key. If both keys collide, redo the search with exact
membership.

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
granite and limestone respectively. The seed, broad rock bodies, folded layers,
fine seams and depth below the original terrain determine the strata. Backing begins
at a tile-center depth of 12 cells. The foreground ore, fluid, gas
and temperature generators never supply these codes. Generation clears
the entire backing before rebuilding it. Gameplay writes, wet allocation,
digging and inventory accounting stay in their own address ranges.

A filled, aligned 4×4 block of rock or soil can hold a larger connected
formation against the backing. Foreground ice, timber, foliage and
individual loose pieces retain their movement and buoyancy rules.
The camera can see dark rock through a dug opening. The backing cannot
be mined, erased, flooded or collected. A pause-menu hint explains the
support rule. The historical CPU reference creates no backing in ordinary play.
Its backing check runs the same small support experiment as device case 70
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
triangular chutes sit outside the planet. The grain supply runs every
fourth step and the mixed case adds water each step. The ledger counts
what actually enters and leaves. Cases 74 and 75 also audit inventories
each step. Cases 76 and 77 stop feeding at step 300. The ordinary player
has no external supply.

The scale graph expands the same four triangular chutes when the
requested budget exceeds 131,072. At 256 tiles on a side the four
chutes together hold 131,584 tiles. At 320 tiles on a side, the
supply starts on 205,440 tiles. Each layout puts four particles in
a tile except where a baffle replaces one grain. The rest of the
planet still runs. Keep the two layouts separate when comparing
rates.

| Budget | Baffle cells | Dry sand | Sand in mixture | Water in mixture | Ports per row |
|---|---:|---:|---:|---:|---:|
| Up to 131,072 | 1,792 | 526,224 | 263,056 | 263,168 | 2,044 |
| Above 131,072 | 2,880 | 821,580 | 410,700 | 410,880 | 2,556 |

The drain covers eight diagonal rows and four rows along each
outer edge. Only one side owns each corner. Cases 74 through 77
check the initial inventory against all additions, departures and
remaining particles after each step. An object from outside the
chute, a lost particle or an unexpected material
fails the run. Check both sides of the 131,072 boundary. An excess
budget of 262,144 must report fewer tiles than it could service.

Measure the oldest eligible tile before limiting service, including
tiles still waiting. Workers take a local maximum across 64 tiles
and send one result per nonempty group. Keep the first waiting tick
until service or loss of eligibility. Clear it on planet replacement.
Case 95 starts the full-world workload three steps before the clock
wraps to 131,070. The oldest tile must keep aging by one through
the first sweep. Case 39 starts at zero as before.

### Moving water and interior currents

A particle carries material, heat and any submerged plant. In Channel a group could
move a connected row of up to 32 falling or 64 lateral particles.
Rule 14 raises only the falling limit to 48.
Reserve the whole route and every member's turn. A one-cell shift
loses its pressure boost. A long row can advance up to eight places
if there is enough head. Only plain water without a submerged plant
may participate. A blocked or unserved position ends the row.
Update the changed ends, velocities, structural supports and wakes.
A transaction contributes no extra service credit.

Fast currents use a local approximation to the pressure and viscosity
terms in [Müller et al.](https://cgl.ethz.ch/Downloads/Publications/Papers/2003/Mue03b/Mue03b.pdf).
Estimate compression from approaching pairs. Add a pressure impulse
and smooth velocity differences over a two-cell radius. A diagonal
pair blocked on both sides cannot exchange an impulse. Each worker
reads the previous velocities, then sixteen workers pack four new
answers each. A full ring of water can carry a current without moving
the interior particles. Keep velocity separate from the material
until a vacancy or a successful group move needs it. On the final
retry, a disjoint 4×4 block can rotate its perimeter velocities.
The short integer stencil cannot solve incompressibility across an
entire lake. The [equations and movement limits](https://github.com/Ryd-rb/Ember/blob/ed3c6945982b13088bf9ea75672788c98ade44e2/GPU-VERIFICATION.md#moving-water-and-interior-currents)
include the current thresholds, damping, rotation and priority rules.

### Pressure search and reaction cost

We tried recording the return direction in two bits of each queued
address. Omitting the parent let 128 lanes check 42 positions in a
batch. In the 4,320-step storm, the average cost of the search pass
rose from 1.594 to 1.636 ms. For the 2,160-step mixed feed it rose
from 0.333 to 0.357 ms. Painting fell from 0.491 to 0.475 ms.
The simpler search again assigns four directions to each of 32
positions. Only a new winner needs to mark its backup key.

Cases 458 and 459 check equal openings and a deeper west opening.
Cases 460 and 461 follow a 482-cell pipe around four bends, with
and without a plug. Cases 487–489 exercise the end of a batch and
the last visit of the ordinary search. At equal depth the earlier
opening must win even if it is found in a different batch.
The deeper west opening wins when seen at zero-based index 383.
Move it one place beyond the search limit and the east side wins.

We also tried reevaluating all eight neighbors of a resting drop
or melt after a change woke the tile. The change to ordered
reactions increased the mean pass time in the storm from 3.347
to 3.567 ms. A displaced particle loses its turn as before. An
awake, unmoved particle goes directly to the live update.

### Queue space and collisions

The primary table has 4,096 slots. Its index is the low twelve bits
of x + 71y. The upper 15 bits of the address distinguish all cells
in a slot. The backup index is the low eleven bits of y + 43x.
Record one bit for each of its 2,048 keys and keep the addresses of
up to 256 backup winners. A new collision checks earlier candidates
in the current batch or the list from earlier batches. Append in
candidate order. If both keys collide or the list would overflow,
restart with the full search before using an answer.

Use a 256-position ring. After visiting n cells, at most 2n + 2 can
be waiting. Only the first cell can contribute four new neighbors.
After 128 visits the ordinary limit of 384 leaves at most 256 waiting.
Long pipes can reuse the ring. Keep the crest outside it. If more
than 256 positions would be pending, restart with the exact queue
of 1,536 positions and a membership table of 2,048 slots.

The pressure pass uses 5,170 words of shared memory per workgroup,
20,680 bytes compared with 31,912 in Vent. Using a 2,048-slot
primary and 1,024-slot backup instead added 116 exact searches in
three short runs. Reducing only the backup to 512 slots added three.
Both layouts passed the physical scenarios. The extra work was
visible in the collision and replay counters.

Cases 470–475 and 481–483 check the contents and discharge of pipes
of length 255 through 257, 511 through 513, 1,025, 1,536 and 1,537.
Only the last stays full. The 15-row elbows in cases 476–478 exercise
the collisions from the 2,048-slot trial. Cases 479 and 480 reproduce
the shortened backup experiment. None should require a replay. In
cases 484–486 two paths compete for the same backup key. The side
path arrives two hops sooner, on the same hop or two hops later.
Only the first forces an exact replay.

### Local currents and ordered reactions

In a diagnostic run, about 62,694 of 81,920 tiles per tick in
the mixed supply case contained adjacent water. Only 23 had
a strong current in the sampled 12×12 patch. The last 1,200
steps of the storm averaged 591 ordered lava updates and 150
ordered water updates. On rereading the neighbors about 99 lava cells
and 62 drops per tick met the local rest conditions.
These are counts from a separate build. Exclude its timings.

Classify the immediate neighbors during the existing 10×10
scan. An impulse requires a strong velocity on the particle
or one of its connected neighbors. A second neighbor can
affect that impulse through pressure. Keep the 12×12 calculation
for those tiles. For a calm tile, check the eight-cell water
ring only when the earlier scan found a possible ring or a
subsequent change woke the tile. The audit checks both the ring
and eligibility for an impulse after ordered updates.

Cases 462–467 check two isolated neighbors, a full ring, motion
just across the tile boundary and a more distant current.
Blocking the two corner routes must isolate a diagonal neighbor.
Opening one route restores its influence. Cases 468 and 469
check lava on an awake tile. It can displace smoke below it.
It cannot displace the same smoke above it.

### Shoreline, shaft and dam

A connected search at its ordinary limit with at least twelve open
edges and no deeper outlet examines both shores. Lanes 0 and 64 keep
separate crests, openings and read masks. Ties use crest, left, right
order. The correction path walks both sides in sequence. Cases 408
and 409 check ties and changes in both source and outlet. The
[shoreline and transport checks](https://github.com/Ryd-rb/Ember/blob/ed3c6945982b13088bf9ea75672788c98ade44e2/GPU-VERIFICATION.md#parallel-checks-at-a-shoreline)
also cover leaves, submerged stems and dry soil.

The shaft starts with 6,096 water particles. At 60 Hz the north shaft
reached 90% in 89 ticks, down from 184 in Mica. The south and east
took 92 and 97 ticks. The sealed tube stayed empty. In the dam case
the initial surplus of 3,800 on the left became a surplus of 374 on
the right at tick 49, then fell to 26. The obstacle case recorded
43 turning blocks in 18 steps. A single eddy can count more than
once. Calm water had no accepted motion. The [earlier measurements](https://github.com/Ryd-rb/Ember/blob/ed3c6945982b13088bf9ea75672788c98ade44e2/GPU-VERIFICATION.md#the-shaft-and-the-return-wave)
include filling across the central half of the mouth, spread in three
orientations and the rejected settlement and material outcomes.

### Cost through the last active tick

Use `node Ember/bench/pace.mjs --water ./Conditions.exe` to run six
basins. Cases 500–507 use the geometry of 400–407. They turn off the
global inventory and the extra pressure replay. The full audit also
forces ordered discharge instead of the usual parallel path. Leave
the small basin gauge and the movement counters on in both runs.
The trial graph draws one frame per tick at 1920 × 1080. Its setup and
gauges differ from ordinary play.

Compare 136 common measurements at each tick. These include the
water count in the chamber, the shaft level, current, movement,
scheduled work, backlog, inlet pressure and rotation. The complete
suite compares the eight pairs including still water and the blocked
shaft. For timing, use 360 steps for each pole, the dam and the deep
banks, 420 for the obstacle and 960 for the east-facing shaft.

A basin must stay quiet for at least 24 ticks at the end of the run.
Record the last tick with service, overdue work, a pending inlet, an
accepted move or a measured current. Sum device frame time through
that tick. Keep the first frame with setup separate. The surge ends
at 90% shaft fill, or after the first 120 ticks in the dam tests.
GPU time adds the cost of each frame. It can differ from elapsed game
time because the clock runs at 60 ticks per second.

To isolate the timing change, rebuild the trials at the original
Tide, Eddy and Vent inputs and the pre-Glimmer build at `534c004`.
Use the two lines from `f92c5cc` that select cases 500–507 in
`prepareTrial`. Only that entry changed in each
compiled program. The other 145, 147, 148 and 148 modules, including
graphics, matched the originals byte for byte. Across the four
versions and six moving basins, all 1,534,080 shared readings at
11,280 steps matched the runs with the pressure audit enabled.
The pre-Glimmer build used Vent's checked trajectory.

| Last active tick | North | South | Dam | Ledge | High banks | East |
|---|---:|---:|---:|---:|---:|---:|
| Tide | 206 | 233 | 133 | 258 | 160 | 321 |
| Eddy | 207 | 209 | 165 | 131 | 122 | 251 |
| Vent and pre-Glimmer | 226 | 236 | 143 | 185 | 172 | 304 |

Three runs varied the order of the four versions. The first Tide
run overlapped another process. We repeated that entire six-scene
run and excluded the overlap. In a separate pass per version, compare
per-kernel measurements against the per-frame runs. All 192 values
matched at all 2,820 steps in each version. The probe still measures
a small basin and draws it every tick. Use the live series below for
clock and frame pacing in populated worlds.

Each entry gives the median milliseconds of GPU execution from
the second frame through the last active tick. The last column
sums the six medians. Keep each version of the movement rules
distinct when comparing the outcome.

| Build | North | South | Dam | Ledge | High banks | East | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| Tide | 1,065 | 1,210 | 694 | 1,428 | 828 | 1,743 | 6,969 |
| Eddy | 1,087 | 1,113 | 909 | 721 | 652 | 1,339 | 5,820 |
| Vent | 1,181 | 1,263 | 769 | 1,029 | 916 | 1,640 | 6,799 |
| Pre-Glimmer | 1,106 | 1,158 | 712 | 951 | 847 | 1,510 | 6,283 |

The totals of the first frame medians were 104, 101, 105 and 96 ms.
The slower settling in the north shaft cost about 4% more than Tide.
Behind the ledge, the later build took 33% less GPU time than Tide.
The median of the three maximum frame times in that surge fell from
8.479 to 6.478 ms. The largest of the three fell from 8.547 to 6.700 ms.
Eddy had the shortest aggregate time but allowed unsupported sheets
to fly. Keep the gravity check.

Vent and the newer build performed the same 782,954 accepted moves
across the six basins and serviced 66,376 tiles. The separate sums
of transport, reactions, current and pressure timings through rest
were 1.740 and 1.752 seconds after setup. These include the scans
and commits for motion. Most of the saving between the two builds
was outside those passes. Do not add these kernel times to frame time.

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

Two rows of 24 water particles in Eddy could sustain one another
in midair, moving 384 cells in 64 ticks. A straight line on the
round planet gained about 200 cells of altitude. Six particles
from a brush stroke were still at launch height on tick 64.

Gravity now pulls the exposed lower edge down. A film can launch
from a ledge only if both rows connect to it with a common velocity
and a clear surface. Suppress the extra thrust when a six-cell
step would climb more than about one cell. The two-row packet
gained at most 1.44 cells. Eight rows gained 7.21. No particle
from the north stroke remained at launch height on tick 64.

[Cases 440–457](https://github.com/Ryd-rb/Ember/blob/ed3c6945982b13088bf9ea75672788c98ade44e2/GPU-VERIFICATION.md#unsupported-sheets-rule-13) include four brush
orientations, a film under a roof and a pressurized jet. The jet
must reach heights 4, 7, 9, 10, 9, 7, 4 and 0 in sequence. Also
limit height spread to 12 and 3 cells at ticks 120 and 240 in all
three shaft orientations.

### Tile service in the original workloads

The same 11 workloads at both GPU caps, 8,192 and 81,920, returned
identical activity summaries. The CPU visits its active list.
The GPU checks for eligible material and carries tiles when the
ordered reactions would exceed the budget. The first ten counts
differed at step one. Material motion and wakes also differ.

| Seed | Case | CPU sum | GPU scheduled | Inactive | Deferred | GPU serviced |
|---|---:|---:|---:|---:|---:|---:|
| 6221105 | 0 | 1,737,604 | 1,755,593 | 248,510 | 37,132 | 1,469,951 |
| 6221105 | 1 | 3,602,873 | 4,335,324 | 299,956 | 190,787 | 3,844,581 |
| 6221105 | 2 | 492,819 | 488,529 | 120,493 | 0 | 368,036 |
| 20261222 | 0 | 2,322,974 | 2,324,795 | 362,958 | 94,806 | 1,867,031 |
| 20261222 | 1 | 3,886,959 | 4,520,260 | 412,297 | 11,294 | 4,096,669 |
| 20261222 | 2 | 868,847 | 839,648 | 230,104 | 0 | 609,544 |
| -123456789 | 0 | 2,122,416 | 2,148,923 | 370,096 | 49,846 | 1,728,981 |
| -123456789 | 1 | 3,813,428 | 4,461,837 | 397,168 | 95,158 | 3,969,511 |
| -123456789 | 2 | 637,210 | 626,579 | 198,321 | 0 | 428,258 |
| 6221105 | 3 | 730,560 | 726,215 | 154,367 | 0 | 571,848 |

Case 4 records activities. Their timing first differed at step 11.
Both solvers recorded the required mask of 2,047 by step 960. The
longest observed wait in this comparison was four ticks for a tile
and 43 ticks for an inlet. The inlet queue never overflowed.

### Swimming and survival

Case 31 samples a different counter at each tick for a day of 8,640
ticks. Compare the same seed and channel at its own observation
time. Channel 14 counts starts of a swim. Returning to dry land
can reset a swim. Channel 16 records drownings by group. Check
channel 17 for unsupported walkers every 64 ticks, 135 checks
per planet on each solver.

| Seed | Processor | Swims | Drownings | Births | Deaths | People | Sheltered households | Raids |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 6221105 | CPU | 942 | 0 | 28 | 2 | 92 | 32 of 32 | 4 |
| 6221105 | GPU | 788 | 1 | 24 | 4 | 88 | 32 of 32 | 5 |
| 20261222 | CPU | 2,027 | 0 | 21 | 4 | 85 | 32 of 32 | 4 |
| 20261222 | GPU | 2,687 | 1 | 19 | 10 | 81 | 32 of 32 | 4 |
| -123456789 | CPU | 1,137 | 1 | 21 | 6 | 80 | 30 of 30 | 3 |
| -123456789 | GPU | 530 | 1 | 22 | 4 | 81 | 30 of 30 | 3 |

The CPU reported 4,106 swim starts and the GPU 4,005. Individual
planets differed by as many as 660 starts. All four drownings
were in the land wildlife group, which includes birds. Neither
solver reported a walker without support for three turns on any
of the 405 checks. At the final observation all 94 households
had shelter. Population totaled 257 on CPU and 250 on GPU.

Movement and survival rules, including the limits on fatigue and
time submerged, are shared. Agents encounter different water
depths, currents and ground after simultaneous movement. In the
first world, the GPU recorded more swims up to tick 3,840 and
fewer by the last sample. Keep the existing per-agent checks.
These three examples cannot establish equal survival rates.

## Integrated checks on 24 December

### Extended load and repeatability

The ordinary full-activation probe puts eight particles in each of
1,044,484 tiles. In the first clock-wrap experiment its starting tick
was odd and all tiles had been scheduled for even ticks. The first
turn returned no work. Queue the initial load in the current bank.
Check the first service count, the next position in the sweep and
the age of the oldest unserved tile. With 81,920 tiles per turn the
oldest age rose from zero to twelve, including the wrap at turn three.

The scale test ran nine cases for 4,632 steps. At 196,608 tiles it
served the full amount for 192 ticks of mixed flow. At 262,144
it served fewer than the limit on all 64 ticks. The minimum was
204,909 tiles. The two cutoff runs had the following inventories at
tick 2,100. Both served 163,840 tiles per tick for the first 300 ticks,
with no more than one tick of waiting. These are counts under
scripted time. Real-time capacity is a separate measurement.

| Case | Material | Start | Added | Removed | Left |
|---|---|---:|---:|---:|---:|
| Dry | Sand | 821,580 | 379,564 | 1,201,127 | 17 |
| Mixed | Sand | 410,700 | 183,171 | 593,844 | 27 |
| Mixed | Water | 410,880 | 629,082 | 1,039,962 | 0 |

All 174 trial scenarios passed across 6,487 steps plus six paired checks.
Eight cases also compared the normal and audited water paths.
Across 88 shared scenarios the player repeated all 4,307,520
values from Vent over 22,435 steps. These include 18 tests of unsupported
water and jets. All 29 summaries of eleven workloads at two budgets
and three full game days matched Glimmer.

The 64-file source inventory had SHA-256
`c982fe95f590560c158342eb81c51b4a292a002b8ebc097af48bb50ec05c8f63`.
The development player had SHA-256
`143cf682f1f491adf6fe3febe564cc22f3e97cb7e7b2946e2e5b20fb3183bbd8`.
The CPU replay covered 4,000 of 4,000 outcomes and the original
134 gameplay checkpoints. The GPU passed eight generation seeds,
the 61 gameplay scenarios, 8,182,819 finite cases, material tests
and the 112-step resize and restore comparison. Across 32 scenarios
the 64-, 128- and 256-lane builds matched all 192 values at every
one of 6,335 steps. Only the first variant rendered in that comparison.
The two other builds also checked the activity of every changed
material word. No change went unmarked.

During a 780-frame mixed load, 38 samples recorded peaks of
1,042,190,336 dedicated and 30,343,168 shared bytes. The process
peaks were 1,192,009,728 private bytes and a 248,541,184-byte working
set. The counters overlap. A separate compiler was running during
correctness and memory checks.

### Glimmer

The 22 launch checks repeated all 192 values at 6,815 steps from
the delivery folder. Initial shader preparation took 109.33 s
while another compiler was active. The next two launches took
0.375 and 0.481 s to prepare. These are sample startup times.
The player reports progress while compiling shaders.

The 128- and 256-lane builds detected no missing tile updates.
The common cases and three-day activity records matched the
previous build. In the 4,320-step storm, gathering four material
samples per active tile took 0.027 ms on average, down from
0.391 ms in the first version that shared samples between
lighting and the survey. In the 2,160-step mixed workload,
the gather itself rose from 0.004 to 0.169 ms. The median time
drawing the frame fell from 1.884 to 1.249 ms.

The table shows GPU execution time in milliseconds at 1920 × 1080.
Each entry lists the median, p95 and p99. For each player, run
`--probe N --workload --seed 6221105 --case ID --kernel-totals --samples`.
The frame count N is 4,320 for painting (100) and the storm (1), and
2,160 for mixed flow (73). All 192 reported values agreed at every
one of the 10,800 steps across these three players.

| Player | Painting | Storm | Mixed |
|---|---|---|---|
| Vent `ed3c694` | 14.094 / 16.278 / 17.724 | 14.702 / 17.283 / 18.692 | 14.225 / 15.293 / 15.845 |
| Shared terrain samples `6424dc2` | 13.161 / 15.220 / 16.535 | 14.364 / 16.744 / 18.087 | 13.461 / 14.760 / 15.417 |
| Glimmer `a83123e` | 12.411 / 14.399 / 15.727 | 13.634 / 15.920 / 17.125 | 13.168 / 14.423 / 15.057 |

These profiles include timestamps for individual passes and use
scripted time. The versions also differ in pressure search, reactions
and wait accounting. Only the release series uses live elapsed time
without individual pass timings.

### Channel

Channel passed all 22 launch checks. Its 6,815 records matched
all 192 fields, with no validation errors. The first launch prepared
shaders in 80.56 s, then two repeats took 0.303 and 0.400 s.
These launches ran during another compiler check. Manual visual
review remains unrecorded.

Run the original portable player and Channel with `--probe 720`,
`--workload`, seed 6221105 and cases 2 and 3. Use 1920×1080 with
rendering. Read the Windows GPU Process Memory counters for the
launched process only. The table shows observed peaks in MiB.
The sampling intervals can miss short peaks. These memory runs
were separate from the timing comparisons.

| Case | Player | Samples | Working set | Private bytes | GPU dedicated | GPU shared | GPU committed |
|---|---|---:|---:|---:|---:|---:|---:|
| 2 | CPU | 13 | 183.59 | 406.18 | 306.22 | 14.44 | 269.66 |
| 2 | GPU | 60 | 157.57 | 943.62 | 891.91 | 28.94 | 869.85 |
| 3 | GPU | 60 | 157.80 | 943.04 | 891.91 | 28.94 | 869.85 |
| 3 | CPU | 37 | 181.87 | 405.75 | 306.22 | 14.44 | 269.66 |

The dedicated counter increased by 585.69 MiB in both workloads.
The GPU carries the packed world, velocities, arbitration storage,
queues, physical records and graphics targets. These Windows counters
overlap. Do not sum them to estimate the machine's memory usage.

[Vent's verification record](https://github.com/Ryd-rb/Ember/blob/ed3c6945982b13088bf9ea75672788c98ade44e2/GPU-VERIFICATION.md#vent-results-on-24-december)
retains the earlier replay, pressure, heat, flight and installation results.

## Earlier failures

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

Channel's first painting profile overlapped a compiler run. Exclude
that measurement. The replacement and the two replacement live minutes
were kept separately from the original contaminated attempts.

## Channel qualification, 24–25 December

The 14 real-time workloads ran for three measured minutes each.
All 42 accepted minutes passed. They covered 151,225 ticks and
150,552 rendered frames with no lost elapsed time. The worst per-run
GPU p95 was 16.085 ms and p99 was 22.084 ms. The two sustained feeds
serviced 81,920 tiles per tick with a maximum wait of one tick.
Presentation was slowest in the lava task at 55.42 frames/s on average.
The present call took 28.766 ms at p95 against 5.057 ms of GPU execution.
These timings do not measure display scanout.

In the 30 million transfer comparison, 47 GPU ticks cost 783.33 ms
under the equal clock. The best conservative CPU bounds were
1,064.21 ms for sand and 1,569.957 ms for mixed. The CPU won the two
smallest rendered budgets and returned from presentation sooner on
the light worlds. Ticks from release to the same threshold were
407/196 for the breach, 16/16 conduit, 407/206 vegetation, 494/243
lava, 56/36 hopper and 102/102 collapse (CPU/GPU).

### Higher caps are not release settings

The scale graph passed 27 short probes (10,676 records including
644 matched controls). For the extended comparison use the five modes
273098304, 273114688, 273122880, 273131072 and 273163840 in one
series. All 15 live attempts count. The joined series **failed**.
These are the worst per-minute percentiles across the three trials
at each cap. The wider chutes apply only to the last row.

| Tiles | Passing minutes | GPU p95 ms | GPU p99 ms | Lost time, µs by trial |
|---:|---:|---:|---:|---|
| 98,304 | 3 | 14.952 | 15.619 | 0 / 0 / 0 |
| 114,688 | 2 | 15.383 | 25.649 | 0 / 0 / 0 |
| 122,880 | 0 | 16.743 | 26.689 | 0 / 0 / 0 |
| 131,072 | 0 | 26.635 | 29.623 | 0 / 0 / 0 |
| 163,840 | 0 | 50.753 | 52.908 | 456,003 / 334,216 / 420,562 |

At 131,072 some frames also had too little eligible work. At 163,840
the observed rate was 624.47–625.80 million positions/s. The original
629,145,600/s target was not sustainable. Keep 81,920 at 60 ticks/s,
314,572,800 positions/s under demand. The 98,304 result is a passing
sample for this workload, not a limit for every possible world.

## Production changes

**New classic planet** or `--case 96 --seed N` keeps the original
seeded foreground sequence. The default and **New rift planet**
use a different height map. Periodic fields give the continent, two raised
shoulders around a fault, valleys and high benches. Climate, materials,
ores, aquifers, caves, vegetation and settlements use those elevations.
Both generators use the same backing boundary, but granite intrusions,
basalt masses and thinner folded limestone beds now vary with the seed.
Rift ore bands break up into clusters at seams and joints. Cut passages
vary in width without cutting into the required clearance. Four reservoir
profiles, local faults and rough shelves replace repeated lenses. Check an
expanded rock envelope before opening any reservoir. The head is radial,
not linked to the slope of the ceiling. No backing contains ore or fluid.

Case 97 runs the rift generator with the terrain contracts, circular
height and slope checks and a reservoir census. Case 98 confirms both
planet choices, including their confirmation step, in one session.
Case 101 runs the 64-slot journal on the rift planet. The rift suite checks
all 135 cycles of a day on each of three seeds. Case 203 adds the rift
power tour at three zooms to the live series. The normal and alternate
transport shapes must agree on every field of the scripted probes.

### Founding a settlement

On rift planets the old score looked at the site and two distant slopes.
It missed channels through the middle and unsupported positions after a
cave was cut. A census before tick one found 8 founders in deep water,
5 in solid terrain and 19 without support among 1,224 people on 20 seeds.
These categories overlap. Ten lost support during excavation.

Score the height range under all four founders as well as the original
bank. Penalize sites near the waterline. Check again after excavation.
For a flooded, buried or unsupported founder, search outward for dry
footing at the original angle, then alternate left and right for up to
128 angle units. Do not remove a settlement to make the check pass.
Case 97 checks every founding citizen after excavation. All 20 planets
kept their town and household counts and passed. Another 64 seeds
(signed low word of i × 2,654,435,769, i = 1 through 64) passed for
3,960 more founders. These are starting conditions, not immunity to
flooding, collapse or drowning during play.

### Communicating water, rule 14

An exposed, blocked water cell can now equalize with a lower free
surface within the same pool. Falling water can also supply this
pressure on the first retry. A seeded probe follows three orthogonal
legs: down into a full column, 16–143 cells across (16–79 for an
interior surge), then up to the **first** vacancy. The maximum source
depth is 112. Every intervening cell must contain plain water. Neither
a diagonal crack nor a wall with a dry gap qualifies. A potential drop
of at least three local cells avoids exciting an already level sea.

This models a pressure impulse through water present in the proposal
snapshot. The intermediate particles do not move on its behalf. Only
the two endpoints are written and arbitrated, subject to the same turn,
velocity and support rules as ordinary flow. No extra service credit
is awarded. The ordered inlet solver still handles long, bent passages
and plant storage. The new path never transports submerged vegetation.
Following drops defer for up to three rounds if the water immediately
below was falling. Downward packets can span 48 particles.
To move into a two- or three-cell gap, a column must be at least
five cells deep or already moving. Cases 508 and 509 start with
the same four-deep column over a two-cell gap, once at rest and
once with downward momentum. The lateral limit stays at 64.
All unsupported-sheet checks remain in force.

Cases 494–499 exercise a 760-column sea. Measure a raised crest against
the natural curvature, a still shore, a 24-wide open shaft, a plugged
shaft, a sealed partition and a submerged opening. Check that long
head transfers are downhill and end in water, including the first
retry. Compare each step with 594–599, which omit the planetary census.
The cave must fill by more than 90% at tick 720 and no unit may cross
the plug. The two shafts begin with exactly 53,334 units each.

### Broad shore search

In the storm the slowest 5% of pressure frames averaged 24 search
waves. Their longest shore walks summed to 3,808 columns per frame.
Rechecking a forecast could require another walk almost every wave.

Reuse the completed breadth-first queue for two blocks of 64 columns.
Each lane estimates one surface near the local tangent. Require water
and an opening above. Verify the step from the preceding column, including
the submerged edge of each drop and any intervening room. Only the prefix
before the first unverified link can contribute. Record precisely the
corresponding reads in the conflict mask. Break height ties by visit order,
then compare the two banks in the original order. After twelve blocks or
no progress, walk any remaining columns from the last verified position
in order. The 160-column per-side limit is unchanged.

Cases 510–519 use a two-cell dip near columns 64, 128 and 160.
Check the last in-range dip, the first out-of-range dip, a blocked
step and a rock lip. Cases 517 and 518 check the chosen opening and
its subsequent rejection above falling water. Both the former walk
and the new search passed these cases and the existing paired shores.

The 4,320-step storm, 4,320-step tool script and 2,160-step mixed feed
matched the earlier rule 14 player on all 192 report words at every step.
With per-kernel timestamps the storm pressure pass fell from 2.419 to
0.990 ms on average, and from 5.729 to 1.739 ms at p95. Frame p95 fell
from 17.875 to 14.460 ms. Pressure p95 in painting fell from 1.038 to
0.379 ms. These are diagnostic runs, not live qualification. Unrolling
the four possible wake calls raised mean ordered reaction time from
3.467 to 3.499 ms in the storm and 3.783 to 3.845 ms in painting. Keep
the loop.

### Contact and visibility

A diagonal ray can no longer melt ice through two sealed corner cells.
The classifier and live reaction use the same reach test. Cases 490–493
close and reopen the first and second crossings. Case 429 checks
cooling basalt against a drop across a corner. Cases 438 and 439
check snow next to a banked flame, with and without a gap. The brush and steam
scenario also checks four flame and smoke directions. Ordinary movement,
vented steam, quenching, displaced water and the unsupported-sheet
limits retain their existing checks.

The weather pass shades whole cells on the world grid. Wind, cloud
water, ice, ash, uplift and daylight control the banks. A separate
narrow strip connects each active cloud to its actual strike, with
a stable fork pattern and the existing discharge timer. The scene
draws scattered mist, soot and sparks instead of smooth halos. These
effects do not write simulation or RNG state. At close zoom a
screen-aligned square highlight replaces the rotated bevel. Its
half-width of 0.3535 cells keeps it inside the same physical cell
even at 45 degrees. Edges, brush coordinates and water occupancy
use the original world grid. Manual visual review is outstanding.
