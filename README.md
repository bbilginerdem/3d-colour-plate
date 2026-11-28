# Kromaweft

## What the app does

Kromaweft is a local-first colour-plate studio. It turns a colour field into a reusable visual palette by letting the user move constrained sampling geometry over that field.

### Core workflow

1. Choose the **2D spectral wheel** or the **3D colour plane**.
2. Move the sampling shape to discover colours.
3. Adjust hue, chroma, lightness, colour count, symmetry, background, and legend options.
4. Review the generated swatches, HEX/OKLCH values, and editable colour roles.
5. Preview the palette in a sample app interface.
6. Export the result as a PNG image or editable SVG plate.

### 2D spectral wheel

- Shows a full 0–360° hue wheel with a white neutral centre and vivid outer edge.
- Dragging any anchor rotates and scales the complete four-anchor ring.
- The ring remains geometrically consistent while its anchors sample different parts of the wheel.
- Hue, chroma, and lightness controls reshape the underlying field and generated palette.

### 3D colour plane

- Displays a full-colour plane where horizontal position maps to hue and vertical position maps to lightness.
- A rigid ellipse sits above the plane and can be dragged across it.
- The ellipse keeps its shape and proportions while moving.
- Its edge anchors sample the colours underneath to generate the palette.
- Dragging empty space orbits the camera.
- Play motion gently moves the ellipse across the field to preview changing palettes.

### Palette and preview

- Generates 3, 5, 7, or 9 colours.
- Suggests Primary, Secondary, Accent, Background, Text, and Extra roles.
- Allows every role to be changed manually.
- Shows HEX and OKLCH values for each colour.
- Applies the active roles to a live sample dashboard/interface.

### Editing and organisation

- Undo/redo with buttons and `Ctrl+Z` / `Ctrl+Shift+Z`.
- Randomise creates a variation without changing the selected workspace.
- Reset returns to the default plate.
- Curated presets load as fully editable starting points.
- The current plate autosaves locally.
- My Plates stores named plates on the current device.

### Sharing and export

- Share links encode the complete plate state directly in the URL.
- Project files provide portable backup and cross-browser transfer.
- PNG export defaults to 2400×2400.
- SVG export preserves editable geometry and text.
- Exports can include colour values and role labels.
- Dark, light, and transparent plate backgrounds are supported.
- 4K and 8K options are marked as Pro in the interface; billing is not implemented in this prototype.

## Prerequisites

- **Node.js** `^20.19.0` or `>=22.12.0`
- **npm** 10 or newer
- A modern browser with WebGL support

Check your versions:

```bash
node --version
npm --version
```

## Start local development

From the project directory:

```bash
npm ci
npm run dev
```

Use `npm install` instead of `npm ci` when intentionally updating dependencies.

Open the URL printed by Vite, usually:

```text
http://localhost:5173
```

To bind only to your machine:

```bash
npm run dev -- --host 127.0.0.1
```

To use a different port:

```bash
npm run dev -- --port 5174
```

The development server hot-reloads source changes.

## Available scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run typecheck` | Run TypeScript validation without emitting app code |
| `npm run build` | Type-check and create the production build in `dist/` |
| `npm run preview` | Serve the production build locally for final testing |

For production/PWA testing, prefer `npm run build` followed by `npm run preview`.

## Project structure

```text
src/
  components/
    AppPreview.tsx       Sample app interface using the active palette
    DiscEditor.tsx       2D full-spectrum colour wheel and anchor interaction
    EllipseEditor.tsx    3D colour plane and draggable sampling ellipse
    PalettePanel.tsx     Generated swatches, roles, and colour values
    PresetGallery.tsx    Editable starter plates
  App.tsx                Workspace layout, controls, history, library, and exports
  color.ts               OKLCH conversion, gamut mapping, and role suggestions
  exportPlate.ts         SVG and PNG plate generation
  plate.ts               Plate state, colour sampling, presets, and randomisation
  storage.ts             Local persistence, share URLs, and project files
  styles.css             Application styling and responsive layout
  types.ts               Shared TypeScript models
  usePlateHistory.ts     Undo/redo state history
public/
  icon.svg               PWA/app icon
vite.config.ts           Vite, React, and PWA configuration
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

Service-worker behaviour is most reliable when testing the production build with `npm run preview`.

## Troubleshooting

### `504 Outdated Optimize Dep` or stale module errors

Stop the dev server and force Vite to rebuild its dependency cache:

```bash
npm run dev -- --force
```

Then hard-refresh the browser.

### The 3D canvas is blank

- Confirm the browser supports WebGL and hardware acceleration is enabled.
- Update the browser and graphics driver.
- Check the browser console for WebGL or module-loading errors.

### Port already in use

Run Vite on another port:

```bash
npm run dev -- --port 5174
```

### Reset local prototype data

Clear the two `kromaweft.*` keys in browser DevTools → Application → Local Storage, or clear site data for the development origin.

## Architecture and data flow

- `PlateState` is the single source of truth for geometry, ranges, palette count, roles, background, and legend settings.
- `plate.ts` samples the active colour field and produces the palette.
- `color.ts` converts OKLCH to sRGB, maps out-of-gamut colours, and suggests roles.
- The 2D editor combines a Canvas colour field with an SVG interaction overlay.
- The 3D editor uses a vertex-coloured Three.js plane, raycasting, pointer events, and OrbitControls.
- `usePlateHistory.ts` maintains undo/redo history around the shared plate state.
- `exportPlate.ts` builds an SVG string, then rasterises it through an Image and Canvas for PNG export.
- `storage.ts` handles local persistence, URL-encoded sharing, and project-file validation.

All colour generation, rendering, saving, and exporting happens in the browser. There is no application backend.

## Technologies and packages

### Runtime dependencies

| Package | Version | Used for |
| --- | --- | --- |
| `react` | `^19.3.1` | Component-based user interface |
| `react-dom` | `^19.3.1` | React rendering into the browser |
| `three` | `^0.187.0` | WebGL colour plane, geometry, handles, and camera controls |
| `colorjs.io` | `^0.7.1` | OKLCH colour conversion, sRGB output, and gamut mapping |
| `lucide-react` | `^1.83.0` | Interface icons |

### Development dependencies

| Package | Version | Used for |
| --- | --- | --- |
| `vite` | `^8.4.0` | Development server and production bundling |
| `@vitejs/plugin-react` | `^6.3.0` | React Fast Refresh and JSX transformation |
| `vite-plugin-pwa` | `^2.0.0` | Web manifest and service-worker generation |
| `typescript` | `^7.0.2` | Static type checking and build validation |
| `@types/react` | `^19.3.3` | React TypeScript definitions |
| `@types/react-dom` | `^19.3.0` | React DOM TypeScript definitions |
| `@types/three` | `^0.187.0` | Three.js TypeScript definitions |

### Browser APIs

- Canvas 2D for the 2D colour wheel and PNG rasterisation
- WebGL through Three.js for the 3D colour plane
- SVG for vector plates and 2D interaction handles
- Pointer Events for dragging and camera interaction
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
- User-authored mathematical formula editing

These are deferred so the core geometry-driven colour workflow can be validated first.
