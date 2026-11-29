# Kromaweft

## What the app does

Kromaweft is a local-first colour-plate studio. It turns a colour field into a reusable visual palette by letting the user move constrained sampling geometry over that field.

### Core workflow

1. Choose the **2D spectral wheel** or the **3D parametric graph**.
2. In 3D, choose one of nine parametric sampler presets and adjust its parameters or transform.
3. Move the sampling geometry to discover colours.
4. Adjust hue, chroma, lightness, colour count, symmetry, background, and legend options.
5. Review the generated swatches, HEX/OKLCH values, and editable colour roles.
6. Preview the palette in a sample app interface.
7. Export the result as a PNG image or editable SVG plate.

### 2D spectral wheel

- Shows a full 0–360° hue wheel with a white neutral centre and vivid outer edge.
- Dragging any anchor rotates and scales the complete four-anchor ring.
- The ring remains geometrically consistent while its anchors sample different parts of the wheel.
- Hue, chroma, and lightness controls reshape the underlying field and generated palette.
- The canvas field and generated swatches use the same OKLCH sampling function, so an anchor represents the colour shown beneath it.

### 3D parametric graph

- Displays labelled OKLab axes, unit ticks, a grid, and an origin marker.
- Includes nine presets: Complement Line, Analogous Arc, Triad Triangle, Tetrad Ring, Polygon, Star, Tint Helix, Lissajous, and Rose.
- Draws each sampler as a deterministic parametric curve.
- Places 3, 5, 7, or 9 instanced sample markers with index labels along the curve.
- Supports arc-length and uniform-t sampling with a phase offset.
- Provides a transform gizmo plus numeric position, rotation, and scale inputs.
- Coalesces each gizmo drag into one undo/redo entry.
- Supports OKLab and OKLCH coordinate modes; the selected mode survives save, share, and project import.
- Shows three orthogonal gamut slice planes through the sampler centroid.
- Draws correction vectors from raw out-of-gamut samples to their mapped colours.
- Supports CSS and clip gamut-mapping policies.
- Flags corrected colours with swatch badges and export annotations.
- Dragging empty space orbits the camera; Top, Front, Iso, and Frame controls are available.

### Custom formulas

- Adds a Custom Formula sampler with live X/Y/Z expression editing.
- Supports `t`, `pi`, `tau`, and `sin`, `cos`, `abs`, `sqrt`, `pow`, `min`, `max`, `clamp`, and `mix`.
- Parses to a whitelisted AST with a 200-node combined limit; no `eval` or `Function` is used.
- Validates numeric domains at points across the `t` interval before committing; curve sampling also fails closed if an invalid value is encountered.
- Shows inline validation errors and preserves the last valid curve while editing.
- Includes preset-formula approximations for every shape in the sampler library.

### Feel and performance

- Motion scrubber with play/pause and 0.25×–2× speed controls.
- Hover tooltips show marker role, HEX, and OKLCH values.
- Reduced-motion preferences disable autoplay while preserving manual scrubbing.
- Render tessellation is reduced without changing the 512-segment sampling lookup.
- Device pixel ratio remains capped at 2.
- Scene rendering is on-demand and explicitly pauses while the tab is hidden.

### Palette and preview

- Generates 3, 5, 7, or 9 colours.
- Suggests Primary, Secondary, Accent, Background, Text, and Extra roles.
- Allows every role to be changed manually.
- Shows HEX and OKLCH values for each colour.
- Applies the active roles to a live sample dashboard/interface.
- Click the preview to expand it into a large desktop or mobile layout.
- Designer use-case cards explain how to choose palettes for SaaS, editorial, commerce, and wellness products.

### Editing and organisation

- Undo/redo with buttons and `Ctrl+Z` / `Ctrl+Shift+Z`.
- Randomise creates a variation without changing the selected workspace.
- Reset returns to the default plate.
- Curated presets load as fully editable starting points.
- The current plate autosaves locally.
- My Plates stores named plates on the current device.

### Sharing and export

- Share links compress the complete PlateState v2 with deflate, encode it as base64url, and prefix it with `v2.`.
- Legacy uncompressed v1 share links remain readable and migrate automatically.
- Project files provide portable backup and cross-browser transfer.
- PNG export defaults to 2400×2400.
- SVG export preserves editable geometry and text.
- Exports can include colour values and role labels.
- Dark, light, and transparent plate backgrounds are supported.
- Exports Shadcn/Tailwind v4 semantic CSS tokens for light and dark themes.
- Exports a canonical eight-section `DESIGN.md` for AI coding agents.
- 4K and 8K options are marked as Pro in the interface; billing is not implemented in this prototype.

## Prerequisites

- **Node.js** `^20.19.0` or `>=22.12.0`
- **pnpm** 10 or newer
- A modern browser with WebGL support

Check your versions:

```bash
node --version
pnpm --version
```

## Start local development

From the project directory:

```bash
pnpm install
pnpm run dev
```

Use `pnpm install` after changing dependencies. npm is also supported, but pnpm is the primary verified workflow.

Open the URL printed by Vite, usually:

```text
http://localhost:5173
```

To bind only to your machine:

```bash
pnpm run dev -- --host 127.0.0.1
```

To use a different port:

```bash
pnpm run dev -- --port 5174
```

The development server hot-reloads source changes.

## Available scripts

| Command              | Purpose                                               |
| -------------------- | ----------------------------------------------------- |
| `pnpm run dev`       | Start the Vite development server                     |
| `pnpm run typecheck` | Run TypeScript validation without emitting app code   |
| `pnpm run test`      | Run the Vitest suite                                  |
| `pnpm run lint`      | Run Biome checks                                      |
| `pnpm run lint:fix`  | Run Biome with safe automatic fixes                   |
| `pnpm run format`    | Format files with Biome                               |
| `pnpm run build`     | Type-check and create the production build in `dist/` |
| `pnpm run preview`   | Serve the production build locally for final testing  |

For production/PWA testing, prefer `pnpm run build` followed by `pnpm run preview`.

## Project structure

```text
src/
  core/
    color.ts             OKLCH conversion, gamut mapping, and role suggestions
    history.ts           Pure transactional undo/redo helpers
    migrate.ts           PlateState v1 → v2 migration and validation
    plate.ts             Plate state, palette generation, presets, and randomisation
    presets.ts           Nine parametric sampler presets and intent descriptions
    sampler.ts           Parametric curves, transforms, and arc-length sampling
    types.ts             Shared pure TypeScript models
  scene/
    ParametricWorkspaceScene.ts  Three.js graph, sampler, markers, gizmo, and lifecycle
    RenderScheduler.ts    Coalesced on-demand animation-frame scheduler
    cameraPresets.ts      Camera preset and framing maths
  ui/
    ParametricWorkspace.tsx  React shell for the imperative 3D scene
    SamplerControls.tsx   Preset, parameter, transform, and sampling controls
  components/
    AppPreview.tsx       Sample app interface using the active palette
    DiscEditor.tsx       2D full-spectrum colour wheel and anchor interaction
    PalettePanel.tsx     Generated swatches, roles, and colour values
    PresetGallery.tsx    Editable starter plates
  App.tsx                Workspace layout, controls, history, library, and exports
  exportPlate.ts         SVG and PNG plate generation
  storage.ts             Local persistence, compressed share URLs, and project files
  styles.css             Application styling and responsive layout
  usePlateHistory.ts     React undo/redo and drag transactions
public/
  icon.svg               PWA/app icon
vite.config.ts           Vite, React, and PWA configuration
biome.json              Biome formatting, linting, and import organisation
```

## Local data and sharing

The prototype is local-first:

- The current plate autosaves to `localStorage`.
- **My Plates** stores named plates on the current device.
- **Share plate** encodes the complete plate state in the URL; no server stores it.
- **Project** exports/imports a portable `.kromaweft` JSON project file.
- PNG and SVG exports are generated entirely in the browser.

Relevant local-storage keys:

```text
kromaweft.current.v1
kromaweft.library.v1
```

Clearing site data removes locally saved plates. Export a project file first if you need a backup.

## PWA notes

PWA support is provided by `vite-plugin-pwa`. The production build generates:

- `dist/manifest.webmanifest`
- `dist/sw.js`
- `dist/workbox-*.js`

Service-worker behaviour is most reliable when testing the production build with `pnpm run preview`.

## Troubleshooting

### `504 Outdated Optimize Dep` or stale module errors

Stop the dev server and force Vite to rebuild its dependency cache:

```bash
pnpm run dev -- --force
```

Then hard-refresh the browser.

### The 3D canvas is blank

- Confirm the browser supports WebGL and hardware acceleration is enabled.
- Update the browser and graphics driver.
- Check the browser console for WebGL or module-loading errors.

### Port already in use

Run Vite on another port:

```bash
pnpm run dev -- --port 5174
```

### Reset local prototype data

Clear the two `kromaweft.*` keys in browser DevTools → Application → Local Storage, or clear site data for the development origin.

## Architecture and data flow

- `PlateState` schema version 2 is the single source of truth for geometry, ranges, palette count, roles, background, and legend settings.
- `core/plate.ts` samples the active colour field and produces the palette.
- `core/sampler.ts` generates deterministic parametric curves and uses a 512-segment arc-length lookup.
- `core/gamut.ts` classifies raw colours, builds centroid slice planes, and calculates raw-to-mapped correction vectors.
- `core/formula.ts` parses and evaluates whitelisted formula ASTs with node and numeric-domain limits.
- `core/motion.ts` provides deterministic phase advancement and speed normalization.
- `core/color.ts` converts OKLCH to sRGB, maps out-of-gamut colours, and suggests roles.
- The 2D editor combines a Canvas colour field with an SVG interaction overlay.
- `scene/ParametricWorkspaceScene.ts` owns every Three.js object and exposes subscribe/update methods to React.
- TransformControls drags emit transient transforms; React updates are throttled to animation frames and committed as one history entry.
- `exportPlate.ts` builds an SVG string, then rasterises it through an Image and Canvas for PNG export.
- `storage.ts` handles v1/v2 migration, local persistence, deflate share URLs, and project-file validation.

All colour generation, rendering, saving, and exporting happens in the browser. There is no application backend.

## Technologies and packages

### Runtime dependencies

| Package        | Version    | Used for                                                                   |
| -------------- | ---------- | -------------------------------------------------------------------------- |
| `react`        | `^19.3.1`  | Component-based user interface                                             |
| `react-dom`    | `^19.3.1`  | React rendering into the browser                                           |
| `three`        | `^0.187.0` | WebGL graph, sampler curves, instanced markers, gizmo, and camera controls |
| `colorjs.io`   | `^0.7.1`   | OKLCH colour conversion, sRGB output, and gamut mapping                    |
| `lucide-react` | `^1.83.0`  | Interface icons                                                            |

### Development dependencies

| Package                | Version    | Used for                                                             |
| ---------------------- | ---------- | -------------------------------------------------------------------- |
| `vite`                 | `^8.4.0`   | Development server and production bundling                           |
| `@vitejs/plugin-react` | `^6.3.0`   | React Fast Refresh and JSX transformation                            |
| `vite-plugin-pwa`      | `^2.0.0`   | Web manifest and service-worker generation                           |
| `typescript`           | `~5.9.3`   | Static type checking and build validation                            |
| `vitest`               | `^5.1.2`   | Unit tests for sampling, migration, history, storage, and scheduling |
| `@biomejs/biome`       | `^2.6.9`   | Formatting, linting, and import organisation                         |
| `@types/react`         | `^19.3.3`  | React TypeScript definitions                                         |
| `@types/react-dom`     | `^19.3.0`  | React DOM TypeScript definitions                                     |
| `@types/three`         | `^0.187.0` | Three.js TypeScript definitions                                      |

### Browser APIs

- Canvas 2D for the 2D colour wheel and PNG rasterisation
- WebGL through Three.js for the 3D parametric graph
- SVG for vector plates and 2D interaction handles
- Pointer Events for dragging, gizmo interaction, and camera controls
- `CompressionStream` / `DecompressionStream` for share-link deflate encoding
- `ResizeObserver` for responsive canvases
- `localStorage` for autosave and My Plates
- Clipboard API for share links
- Service Worker and Web App Manifest for PWA/offline support

## Current prototype boundaries

The current build does not include:

- User accounts or authentication
- Cloud sync or server-side plate storage
- Payment processing or licence enforcement
- Arbitrary 3D model import
- Multi-shape layered compositions
- Freeform anchor deformation

These are deferred so the core geometry-driven colour workflow can be validated first.
