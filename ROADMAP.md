# Roadmap

Last reviewed on 2026-12-02. Specs are in `specs/`, working rules in `AGENTS.md`, and the feature list in `README.md`.

## Where the project stands

Spec 001, the 3D parametric workspace, is complete: all seven milestones shipped on 2026-11-29 and 2026-11-30. After it closed, the 2D wheel gained nine harmony shapes as a separate request, which moved PlateState to schema version 5.

| Work                                                             | Commit                          | Notes                                                                                     |
| ---------------------------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------- |
| M1 Scene scaffolding                                             | `7b49e75`                       | Axes, grid, camera presets, on-demand rendering, WebGL context-loss fallback to 2D        |
| M2 Sampler core and presets                                      | `2e3883e`                       | Nine presets, 512-segment arc-length lookup, PlateState v2, one undo entry per drag       |
| M3 Gamut feedback                                                | `563a334`                       | Slice planes, correction vectors, CSS/clip policy, swatch badges                          |
| M4 Formula engine                                                | `563a334`, `7904d14`            | Whitelisted AST, 200-node cap, numeric-domain validation                                  |
| M5 Feel and performance                                          | `ed52d9e`, `8839817`, `42ef539` | Motion scrubber, tooltips, reduced motion, hidden-tab pause; drag budget not yet profiled |
| M6 Colour plane                                                  | `4c7bfca`                       | Landed with M7; v3 plane plates migrate to the volume                                     |
| M7 Volumetric colour space                                       | `4c7bfca`                       | Hue/lightness/chroma volume, 3D rigid dragging, PlateState v4                             |
| Expanded preview, use cases, Shadcn/Tailwind tokens, `DESIGN.md` | `1efd360`                       | Outside spec 001                                                                          |
| TypeScript 7, faster first load, dialog and UI polish            | `42ef539`                       | Outside spec 001                                                                          |
| 2D harmony shapes                                                | `5ac8dae`                       | Outside spec 001; PlateState v5                                                           |

Baselines, for comparing later work:

- **Verification (2026-12-01):** typecheck, lint, 99 tests in 15 files and the production build pass.
- **Build (2026-12-01):** entry chunk 345 kB (114 kB gzip); lazy `three` chunk 582 kB (146 kB gzip); lazy `Workspace3D` chunk 76 kB (19 kB gzip). The PWA precaches 10 entries, 1,028 KiB.
- **Lighthouse (2026-11-30, local production build):** mobile performance 98–100 with total blocking time 10–40 ms, desktop 99–100, accessibility 100, SEO 100. Measure in a clean browser profile: extensions or antivirus software that inject scripts lower the performance and best-practices scores.

## Now

1. **Clear the remaining audit findings.** The critical cross-spawn advisory ([GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)) was fixed on 2026-12-01 by moving both lockfiles from cross-spawn 7.0.6 to 7.1.2. `pnpm audit` still reports 3 moderate advisories, all in build-time tooling under `vite-plugin-pwa > workbox-build > glob`; `pnpm audit --prod` is clean, so the shipped app is not affected.
   - glob 11.1.0 ([GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)), fixed in 13.0.7.
   - minimatch 10.2.6 ([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4)), fixed in 11.0.8.
   - Both fixes are major versions; workbox-build 7.4.1, the latest, requires glob `^11.0.1`. Done when an upstream release or a tested override clears them and the build still emits the same service worker and precache list.
     Done on 2026-12-01:

- **Symmetry toggle removed.** "Mirror opposite anchors" never had an effect: the 2D shapes are rigid, so they are always symmetric, and independent anchor editing is a spec 001 non-goal. The control and the `symmetry` field are gone. No schema bump was needed: the migration already builds plates field by field, so older local, share and project data loads without the field, and older app versions default it when it is missing. A storage test covers all three sources.
- **`public/llms.txt`** documents `v5.` share links and notes that `v2.`–`v4.` links still load.
- **Colour round-trip tests** in `core/color.test.ts`: OKLCH → hex → OKLCH within 0.006 in OKLab for in-gamut colours, hex → OKLCH → hex exactly, hue wrap at 0°/360°, achromatic colours, out-of-gamut colours under both gamut policies, and every generated palette colour.
- **Keyboard control for the 2D wheel.** Anchors are focusable sliders: Left/Right rotate by 5°, Up/Down resize by 3%, and Shift gives 15° and 10%. A key press, including a held key, is one undo entry. Screen readers announce each anchor's angle and distance from the centre.

## Next

2. **Profile the drag budget.** `AGENTS.md` sets 60 fps during drag on a mid-tier laptop with no React re-render per pointermove, and M5 closed without a recorded profile. Record performance traces for a 2D anchor drag, a 3D gizmo drag and a direct volume drag, and add the numbers to the baselines above.
3. **Move the motion layer's Three.js code into `src/scene/`.** `src/ui/MotionLayer.tsx` creates its own renderer, scene, geometry and material, which `AGENTS.md` reserves for the scene layer. Move it behind a subscribe/update class like `ParametricWorkspaceScene`.
4. **Run the verification in CI.** No workflow runs typecheck, tests, lint and build on push; only the Vercel deployment builds the app. Add a GitHub Actions workflow that uses pnpm.
5. **Settle on one package manager.** Both `pnpm-lock.yaml` and `package-lock.json` are committed; the README calls pnpm the primary workflow, while `AGENTS.md` lists `npm run` commands. See Open decisions.
6. **Re-run Lighthouse** on a production build that includes the 2D harmony shapes, and update the baseline.

## Spec 002: mobile apps (active)

[Spec 002](specs/002-mobile-capacitor.md), written on 2026-12-02, ships iOS and Android apps by wrapping the existing Vite build in Capacitor, with the web app and PWA unchanged. Its six milestones run one per session:

- **M1 Touch parity:** depth moves, marker inspection, larger touch targets and safe areas on the web.
- **M2 Platform adapter:** saving, sharing and storage behind `src/platform/`, with no web behaviour change.
- **M3 Android shell.**
- **M4 iOS shell.**
- **M5 Deep links:** `?plate=` links open the app.
- **M6 Store release.**

M1 and M2 are web-only and need no decisions. Before M3, the owner picks the app ID, the store name and the canonical share domain, and opens the developer accounts (spec 002, Decisions needed before M3).

## Later: candidates for spec 003

Each needs its own spec in `specs/` before work starts. These come from the README's prototype boundaries and spec 001's non-goals.

- Multi-shape layered compositions.
- Freeform anchor deformation.
- Parametric surfaces; spec 001 samples curves only.
- Arbitrary 3D model import.
- A WebGPU renderer.

## Out of scope while there is no backend

- Accounts, authentication, cloud sync and server-side plate storage.
- Payments and licence enforcement. The 4K and 8K PNG sizes are labelled Pro and only show a notice.

## Open decisions

1. **Pro export sizes:** keep the 4K/8K notice, unlock the sizes for everyone, or hide them until billing exists. Spec 002 hides them in the native apps either way.
2. **Package manager:** pnpm only (set `packageManager`, update `AGENTS.md`, delete `package-lock.json`), or keep both lockfiles and check in CI that they agree.
3. **Spec 002 inputs before M3:** app ID, store name, canonical share domain (the Vercel subdomain or a custom domain) and developer accounts.
