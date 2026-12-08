# Kromaweft — Agent Rules

## What this is
Local-first colour-plate studio. No backend. All colour math, rendering,
storage, and export run in the browser. PlateState is the single source of truth.

## Architecture (non-negotiable)
- src/core/    Pure TypeScript: plate state, sampling math, colour conversion.
               NO imports of react, three, or DOM APIs. Must be unit-testable.
- src/scene/   Imperative Three.js layer. Owns renderer, scene graph, controls.
               Exposes subscribe/update; never imports React.
- src/ui/      React components. Read state, dispatch actions. No colour math,
               no direct Three.js object creation.
- All colour conversion goes through core/color.ts (colorjs.io). No ad-hoc
  conversions in components or shaders except the documented GLSL field shader.
- Three.js objects are never stored in React state. Drag updates go through
  refs + rAF; React state updates are throttled to animation frames.
- Undo history: one entry per user gesture (pointerdown→pointerup), never per
  pointermove. Use begin/end transactions in usePlateHistory.

## State and persistence
- PlateState carries schemaVersion. Any shape change requires a migration
  function and a test covering old localStorage, share URLs, and project files.
- Share encoding: JSON → deflate → base64url, prefixed with schema version.

## Security
- Never use eval() or new Function(). Formula mode uses a parsed AST with a
  whitelisted function set and a node-count cap.

## Performance budgets
- 60 fps during drag on a mid-tier laptop; no React re-render per pointermove.
- Idle scene renders on demand only. devicePixelRatio capped at 2.
- Instanced meshes for repeated markers/handles. Zero allocations in frame loop.
- Dispose geometries/materials/textures on unmount; handle webglcontextlost.

## Verification (must pass before you report done)
- pnpm run typecheck
- pnpm run test       (vitest: colour round-trips, sampling golden tests, migrations)
- pnpm run build

## Working agreement
- Implement ONE milestone from the active spec per session. Plan first: list
  files you will touch. Stop when acceptance criteria pass. Do not refactor
  unrelated code. New runtime dependencies require justification in the summary.
- UI text: English. Tone: precise, calm. No emoji in the product UI.
