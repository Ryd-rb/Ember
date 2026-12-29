# Ember

Ember is a technical demo for [Trame](https://github.com/Ryd-rb/Trame), a low-level language designed for AI-driven development. It uses Trame to define a planetary simulation, the frame loop, Vulkan shaders, and executable checks.

<p align="center">
  <picture>
    <source type="image/avif" srcset="docs/ember-tour.avif">
    <img src="docs/ember-tour.gif" width="960" alt="Lightning strikes a village. The camera pans right to goblins climbing through the rain, follows their ladder down to a torchlit hall, then pulls back to reveal the planet.">
  </picture>
</p>

## Two execution paths

The default build simulates the world on the CPU. The experimental build moves simulation to Vulkan compute. Both use the same [graphics module](optics.trame) (`!g2`), which Trame compiles to SPIR-V.

| Component | CPU reference | GPU experiment |
| --- | --- | --- |
| Entry point | [`main.trame`](main.trame) (`!a2` application) | [`play.trame`](play.trame) (`!d2` device graph) |
| Scheduling | The frame loop calls [`interact` and `simulate`](hands.trame), then [`compose`](interface.trame). | The graph dispatches compute kernels for world generation, input, simulation, and UI layout. |
| Terrain generation | [`strata`](crust.trame#L198) (`!k2`) processes one tile per call. | [`geologyMap`](formation.trame#L163) (`!c2`) assigns one tile per compute invocation. |

Trame's Windows host handles the window, device input, font rasterization, and Vulkan submission. Ember defines the game rules and draw passes in `.trame` files.

## One cell, from simulation to shader

The 8,192 × 8,192 terrain grid occupies 64 MiB. Each 8 × 8 tile contains 16 words of 32 bits each. A cell takes one byte: four bits for the material and four for a material-specific property.

[`planet.trame`](planet.trame#L94) reads a cell using Trame's fixed-arity prefix syntax:

```text
fn read i g:r p ::
  return and >>> get g address p lane p 255
```

`address p` selects a word from the buffer view `g`. `lane p` gives the bit shift for the requested byte. The final mask keeps eight bits. The [shader's `at` function](optics.trame#L125) reads the same layout from a pair of world coordinates.

## Verification

- [`main.trame`](main.trame#L64) declares finite input domains for the predicates in [`laws.trame`](laws.trame). For example, `addressLaw` checks the first and last cell of every tile across all 1,048,576 tiles.
- [`README.trame`](README.trame) is the build program (`!b2`). It lists source modules and 11 seeded workloads with expected results. The CPU build compares the compiled executable against source replay at gameplay checkpoints.
- The [GPU verification record](GPU-VERIFICATION.md) reports measurements and open issues against the [GPU design and release criteria](GPU-DESIGN.md). The CPU reference remains the default.

[Build instructions and compiler revision](README.trame#L22) · [Trame source grammar](https://github.com/Ryd-rb/Trame/blob/79a5362874dedf732e85b72ecbc31013fb75aef7/bootstrap/source/README.md)
