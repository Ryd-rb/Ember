# Ember

**A falling-sand sandbox on a living planet.** Cut a river through the hillside and watch what happens to the houses downstream. Follow a goblin raid back to the tunnels beneath the village.

<p align="center">
  <picture>
    <source type="image/avif" srcset="docs/ember-tour.avif">
    <img src="docs/ember-tour.gif" width="960" alt="Lightning strikes a village. The camera pans right to goblins climbing through the rain, follows their ladder down to a torchlit hall, then pulls back to reveal the planet.">
  </picture>
</p>

[Build the current game](#build-from-source) · [Download the early Windows preview](https://github.com/Ryd-rb/Ember/releases/tag/v0.1.0-preview.1) · [Controls](#controls)

## Play

**To visit the village in the clip**, [build from source](#build-from-source), launch with `--seed 6221105`, and press **Tab** twice. Look for the ladder on the right. Press **F** to follow a raiding party, or switch to Sandbox with **G** and use **2** to call a storm.

The clip uses a scripted camera, slow motion, and staged weather over a live raid. The seed gives you the same starting terrain, not a replay.

**To play without building**, extract `Ember-0.1.0-Windows-x64.zip` from the [release assets](https://github.com/Ryd-rb/Ember/releases/tag/v0.1.0-preview.1) and open `Ember.exe`. This earlier preview lets you sculpt terrain and experiment with materials. It predates villages and Sandbox powers.

Ember needs Windows x64, Vulkan 1.3 with dynamic rendering, XInput 1.4, Segoe UI, and the [Visual C++ x64 runtime](https://aka.ms/vc14/vc_redist.x64.exe).

### Three more things to try

- **Flood a shoreline.** Watch builders choose dry ground for a lodge. When space runs out along the coast, they may raise the floor on stilts.
- **Follow a trade route.** Press **T** to join a caravan or wait for one to leave. Merchants carry timber and food between towns. At deep water they need enough wood to build a boat.
- **Make an island.** In God mode, draw lava into the sea. Water turns to steam and the lava cools into rock. Press **Y** to watch the edges form at quarter speed.

Worlds live in memory. Quitting or starting a new planet discards your changes. A seed recreates the starting world, not a saved game.

## Controls

| Action | Keyboard and mouse |
| --- | --- |
| Orbit, pan, zoom | **← →**, **W / S**, scroll wheel or **↑ ↓** |
| Reset the camera | **R** |
| Visit the next village or cave | **Tab** or **C** |
| Follow a caravan or raid | **T** or **F**. Move the camera to stop following. |
| Switch between God and Sandbox | **G** |
| Select a tool, cycle tools | **1–9**, **X** |
| Resize the brush, erase | **+ / −**, right mouse or **E** to toggle |
| Quarter speed, hide tools, pause | **Y**, **H**, **Esc** or **Space** |

**God mode:** drag to paint. **Sandbox:** click to trigger a power. Each power holds two charges and recharges over time.

| Key | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| God | Sand | Water | Rock | Lava | Fire | Tree | Wood | Leaves | Smoke |
| Sandbox | Rain | Storm | Eruption | Frost | Bloom | Wildlife | Quake | Tide | Meteor |

Touch and controller input are supported. See the [full control guide](README.trame) for stick, trigger, and button mappings.

## Build from source

Install Git, Node.js 24, Rust 1.98.1 (`x86_64-pc-windows-msvc`), the MSVC C++ build tools, the Windows SDK, and the Vulkan SDK. Make sure `spirv-val` is on your `PATH`.

Run these commands in PowerShell in a fresh directory. If you already have Ember, start in its parent directory and skip the first command. Keep the two repositories side by side.

```powershell
git clone https://github.com/Ryd-rb/Ember.git Ember
git -c core.autocrlf=false clone https://github.com/Ryd-rb/Trame.git Trame
git -C Trame -c core.autocrlf=false checkout --detach 79a5362874dedf732e85b72ecbc31013fb75aef7
cargo fetch --manifest-path Trame/bootstrap/surface/Cargo.toml --locked
node Trame/tools/tramec-surface.mjs Ember Ember.exe --portable
./Ember.exe --check | Out-String
./Ember.exe --windowed --seed 6221105
```

The default build runs the simulation on the CPU and renders with Vulkan. An **experimental GPU simulation** is also available. From the same directory, run:

```powershell
node Trame/tools/tramec-device.mjs Ember Ember-GPU.exe play
./Ember-GPU.exe --windowed --seed 6221105
```

Use a new output filename for each build. The GPU player prepares its pipelines on first launch and runs at 60 ticks per second, compared with 120 for the CPU reference.

## Inside the planet

Ember is written in [Trame](https://github.com/Ryd-rb/Trame), from world generation to the Vulkan shaders. The planet occupies an 8,192 × 8,192 grid. Gravity points toward the center, so a river on the far side of the planet falls in the opposite direction.

| Start here | What to look for |
| --- | --- |
| [Crust](crust.trame) · [Pockets](pockets.trame) | How rock layers, ore veins, aquifers, and magma chambers form |
| [Water](hydraulics.trame) · [Clouds](clouds.trame) · [Weather](weather.trame) | How pressure moves water and clouds carry it back over land |
| [Villages](villageLife.trame) · [Trade](commerce.trame) · [Raids](raids.trame) | How households build, exchange supplies, and defend settlements |
| [CPU player](main.trame) · [GPU player](play.trame) · [Rendering](optics.trame) | How the two simulation paths draw the same world |

The [Trame build program](README.trame) contains the source list, gameplay checks, and simulation notes. The [GPU design](GPU-DESIGN.md) and [verification record](GPU-VERIFICATION.md) describe what the experimental player changes and which checks it has passed.
