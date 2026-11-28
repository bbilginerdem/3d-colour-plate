# Spec 001 — 3D Parametric Sampling Workspace

## Goal
Replace the ellipse-over-plane with a colour-space graph: labelled axes from
(0,0,0), visible gamut, and a parametric sampling geometry whose points
generate the palette. Keep the 2D wheel unchanged.

## Data model (PlateState v2)
interface SamplerState {
  kind: 'line'|'arc'|'ring'|'polygon'|'star'|'helix'|'lissajous'|'rose'|'custom';
  space: 'oklab' | 'oklch';            // oklab default: x=a, y=b, z=L
  params: Record<string, number>;      // per-kind, validated, with defaults
  transform: { position: [number,number,number];
               rotation: [number,number,number]; scale: number };
  formula?: { x: string; y: string; z: string };  // kind='custom' only, t in [0,1]
  sampling: { count: 3|5|7|9; distribution: 'arc-length'|'uniform-t';
              phase: number };          // phase 0..1 shifts start point
  gamutPolicy: 'css' | 'clip';          // colorjs.io toGamut method
}
Migration: v1 ellipse → kind:'ring' with equivalent transform. Old share links
and project files must load.

## Preset shapes (params in parentheses)
Complement Line (length), Analogous Arc (radius, sweep), Triad Triangle /
Tetrad Ring / Polygon (radius, sides), Star (rOuter, rInner, points),
Tint Helix (radius, turns, height), Lissajous (a, b, phase), Rose (k, radius).
Each preset ships with a thumbnail and a one-line palette-intent description.

## Formula engine
- Variables: t (0..1), constants pi, tau. Functions: sin, cos, abs, sqrt, pow,
  min, max, clamp, mix. Parse to AST (jsep or hand-rolled Pratt). Cap 200 nodes.
- Live validation with inline error messages; invalid formula keeps last valid
  curve. Preset-formula dropdown mirrors the shape library.

## Milestones (one per agent session)
M1 Scene scaffolding: axis arrows + labels + ticks, unit grid, origin marker,
   camera presets (top/front/iso), frame-selection, damped orbit, on-demand
   rendering, disposal, context-loss fallback to 2D editor.
   Accept: labelled axes visible; zero renders when idle; typecheck/tests green.
M2 Sampler core + presets: pure core/sampler.ts (parametric curves, arc-length
   reparameterisation via 512-segment lookup), SamplerState + migration,
   instanced sample markers with index labels, transform gizmo + numeric inputs,
   history coalescing.
   Accept: all 8 presets load; golden tests prove deterministic samples;
   one drag = one undo entry.
M3 Gamut feedback: three orthogonal gamut slice planes through the sampler
   centroid; correction vectors from raw to mapped samples; policy toggle;
   swatch badges for corrected colours.
   Accept: out-of-gamut samples visibly flagged; css vs clip changes results
   deterministically in tests.
M4 Formula engine: parser, whitelist, validation UI, custom kind, preset
   formulas. Accept: no eval/Function anywhere; hostile inputs rejected in
   tests; preset formulas approximate their shape counterparts.
M5 Feel + performance: GLSL field shader or reduced tessellation, motion
   scrubber with speed control, hover tooltips (HEX/OKLCH), reduced-motion
   support, DPR cap, hidden-tab pause.
   Accept: budgets in AGENTS.md met; profiler shows no per-pointermove renders.

## Non-goals (this spec)
No freeform anchor deformation, no parametric surfaces (curves only), no
WebGPU rewrite, no billing, no changes to the 2D wheel.
