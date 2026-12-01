# Roadmap

Last reviewed on 2026-12-01. Specs are in `specs/`, working rules in `AGENTS.md`, and the feature list in `README.md`.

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

- **Verification (2026-12-01):** typecheck, lint, 90 tests in 15 files and the production build pass.
- **Build (2026-12-01):** entry chunk 344 kB (113 kB gzip); lazy `three` chunk 582 kB (146 kB gzip); lazy `Workspace3D` chunk 76 kB (19 kB gzip). The PWA precaches 10 entries, 1,027 KiB.
- **Lighthouse (2026-11-30, local production build):** mobile performance 98–100 with total blocking time 10–40 ms, desktop 99–100, accessibility 100, SEO 100. Measure in a clean browser profile: extensions or antivirus software that inject scripts lower the performance and best-practices scores.

## Now

1. **Clear the remaining audit findings.** The critical cross-spawn advisory ([GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)) was fixed on 2026-12-01 by moving both lockfiles from cross-spawn 7.0.6 to 7.1.2. `pnpm audit` still reports 3 moderate advisories, all in build-time tooling under `vite-plugin-pwa > workbox-build > glob`; `pnpm audit --prod` is clean, so the shipped app is not affected.
   - glob 11.1.0 ([GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)), fixed in 13.0.7.
   - minimatch 10.2.6 ([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4)), fixed in 11.0.8.
   - Both fixes are major versions; workbox-build 7.4.1, the latest, requires glob `^11.0.1`. Done when an upstream release or a tested override clears them and the build still emits the same service worker and precache list.
2. **Wire up or remove the Symmetry toggle.** The "Mirror opposite anchors" switch is saved, shared and migrated, but no code reads `state.symmetry`; it has had no effect since the first commit. Mirroring belongs in `core/disc2d.ts`. Removing the field from PlateState needs a v6 migration and tests (`AGENTS.md`); hiding the control does not. See Open decisions.
3. **Fix the share-link format in `public/llms.txt`.** It documents `?plate=v4.…`; the app has written `v5.` links since `5ac8dae`.
4. **Add colour round-trip tests.** `AGENTS.md` lists colour round-trips among the required tests, but `core/color.test.ts` only checks text contrast. Done when a test converts sampled OKLCH colours to sRGB hex and back within a stated tolerance, including hue wrap at 0°/360° and achromatic colours.
5. **Make the 2D wheel usable without a pointer.** Anchors respond only to drags. The 3D sampler has numeric transform inputs; the wheel has no keyboard or numeric alternative. Done when a focused anchor rotates and scales the shape with the arrow keys, each key press is one undo entry, and screen readers announce the shape's angle and size.

## Next

6. **Profile the drag budget.** `AGENTS.md` sets 60 fps during drag on a mid-tier laptop with no React re-render per pointermove, and M5 closed without a recorded profile. Record performance traces for a 2D anchor drag, a 3D gizmo drag and a direct volume drag, and add the numbers to the baselines above.
7. **Move the motion layer's Three.js code into `src/scene/`.** `src/ui/MotionLayer.tsx` creates its own renderer, scene, geometry and material, which `AGENTS.md` reserves for the scene layer. Move it behind a subscribe/update class like `ParametricWorkspaceScene`.
8. **Run the verification in CI.** No workflow runs typecheck, tests, lint and build on push; only the Vercel deployment builds the app. Add a GitHub Actions workflow that uses pnpm.
9. **Settle on one package manager.** Both `pnpm-lock.yaml` and `package-lock.json` are committed; the README calls pnpm the primary workflow, while `AGENTS.md` lists `npm run` commands. See Open decisions.
10. **Re-run Lighthouse** on a production build that includes the 2D harmony shapes, and update the baseline.

## Later: candidates for spec 002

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

1. **Symmetry toggle:** implement mirroring for the 2D shapes, or remove the control.
2. **Pro export sizes:** keep the 4K/8K notice, unlock the sizes for everyone, or hide them until billing exists.
3. **Package manager:** pnpm only (set `packageManager`, update `AGENTS.md`, delete `package-lock.json`), or keep both lockfiles and check in CI that they agree.
4. **Spec 002:** which of the candidates above comes next.
