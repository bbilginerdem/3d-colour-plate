# Spec 001 — 3D Parametric Sampling Workspace

Status: complete. M1–M7 shipped on 2026-11-29 and 2026-11-30; M6 and M7
landed together in 4c7bfca. PlateState has since moved to v5 for the 2D
harmony shapes (5ac8dae), a separate request outside this spec. Follow-up
work is tracked in ROADMAP.md.

## Goal
Replace the ellipse-over-plane with a colour-space graph: labelled axes from
(0,0,0), visible gamut, and a parametric sampling geometry whose points
generate the palette. Keep the 2D wheel unchanged. M6 adds a transparent
hue/lightness plane and M7 expands it into a true hue/lightness/chroma volume
inside the same XYZ graph design.

## Data model (PlateState v4)
interface SamplerState {
  kind: 'line'|'arc'|'ring'|'polygon'|'star'|'helix'|'lissajous'|'rose'|'custom';
  field: 'graph' | 'volume';    // volume default; legacy 'plane' migrates here
  space: 'oklab' | 'oklch';            // oklab default: x=a, y=b, z=L
  params: Record<string, number>;      // per-kind, validated, with defaults
  transform: { position: [number,number,number];
               rotation: [number,number,number]; scale: number };
  formula?: { x: string; y: string; z: string };  // kind='custom' only, t in [0,1]
  sampling: { count: 3|5|7|9; distribution: 'arc-length'|'uniform-t';
              phase: number };          // phase 0..1 shifts start point
  gamutPolicy: 'css' | 'clip';          // colorjs.io toGamut method
}
Migration: v1 ellipse → kind:'ring' with equivalent transform. v2 plates migrate
with field:'graph'; v3 field:'plane' migrates to field:'volume'. All local,
share, and project data lands in v4 without loss. New samplers default to
field:'volume'. Old share links and project files must load.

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
M6 Colour plane: continuous hue/lightness field rendered as a transparent
   overlay inside the original XYZ graph, rigid shape dragging, plane/graph
   toggle, plane-aware transforms and framing, graph-only feedback overlays
   hidden in plane mode, and PlateState v3 migration.
   Accept: dragging a closed shape moves it without deformation; empty space
   orbits; one drag is one undo entry; palette samples match the plane field;
   v1/v2 local, share, and project data migrate without loss; graph mode still
   passes M1–M5 checks.
M7 Volumetric colour space: X=hue, Y=lightness, Z=chroma; transparent chroma
   slices and a bounding box inside the XYZ graph; full 3D rigid transforms;
   camera-facing direct dragging; volume/graph toggle; PlateState v4 migration.
   Accept: the field has visible depth from Iso/Top/Front; shape movement changes
   all three coordinates; palette samples match the 3D volume; v1–v3 local,
   share, and project data migrate without loss; graph mode remains unchanged.

## Non-goals (this spec)
No freeform anchor deformation, no parametric surfaces (curves only), no
WebGPU rewrite, no billing, no changes to the 2D wheel.
