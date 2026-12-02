# Spec 002 — Mobile Apps with Capacitor

Status: active. Written on 2026-12-02. No milestone has started.

## Goal
Ship Kromaweft as installable iOS and Android apps without forking the
codebase. The existing Vite build runs inside a Capacitor native shell, so
core/, scene/, and almost all of ui/ stay shared with the web app. The web
app and PWA keep working unchanged, and every phone gesture works by touch
alone.

Why Capacitor: the app is one large drawing surface (Three.js/WebGL, a
Canvas 2D field, SVG overlays and exports, CompressionStream share links),
and all of it runs unchanged in WKWebView and Android WebView. A React Native
or Expo port would keep only core/ and rewrite the field, overlay, scene,
and gesture code.

## Architecture
- New layer src/platform/: browser and native capabilities behind one
  interface. No React, no Three.js, no colour math. AGENTS.md gains this
  layer when M2 lands.
    interface Platform {
      kind: 'web' | 'ios' | 'android'
      saveFile(blob: Blob, filename: string): Promise<void>
      shareLink(url: string, title: string): Promise<'shared' | 'copied'>
      storage: { read(key): string | null; write(key, value): void }
      publicOrigin: string          // origin used in share links
      onOpenUrl(listener: (url: string) => void): () => void
    }
- web implementation: today's behaviour (download link, clipboard,
  localStorage, window.location.origin). native implementation: Capacitor
  Filesystem + Share, Preferences, App plugin.
- storage.ts keeps encoding, migration, and validation; it reads and writes
  through platform.storage. Storage reads stay synchronous: native hydrates
  a Preferences cache before the first render while the splash screen is up,
  so the first render still needs no loading state.
- Share links always use publicOrigin, never window.location (which is
  capacitor://localhost or https://localhost inside the apps).
- Native builds use `vite build --mode native`: no service worker or
  manifest (assets are bundled), Pro export sizes hidden.
- No PlateState change and no schema bump. Storage keys stay
  kromaweft.current.v1 and kromaweft.library.v1.

## Decisions needed before M3
1. App ID / bundle ID: reverse-DNS of a domain you own (fixed after release).
2. Store display name and short description.
3. Canonical share domain: 3d-colour-plate.vercel.app or a custom domain.
   Deep links bind to it for the life of the app; a custom domain is safer.
4. Developer accounts: Apple Developer Program; Google Play Console (check
   the current testing requirement for new personal accounts).
5. iOS builds: this machine runs Windows, so iOS needs a Mac or a cloud
   macOS build (GitHub Actions macOS runner or Codemagic).

## Milestones (one per agent session)
M1 Touch parity (web only): Depth toggle in the 3D toolbar for touch
   (replaces Shift-drag; UI state, not PlateState); tap a marker to show its
   tooltip, tap elsewhere to hide it; invisible 44 px hit areas for 2D
   anchors and 3D gizmo handles on coarse pointers; viewport-fit=cover with
   env(safe-area-inset-*) padding; layout pass at 360×740 and 390×844.
   Accept: every 2D and 3D action, including depth moves and marker
   inspection, works by touch alone in mobile emulation and on one real
   phone; one drag is one undo entry; Lighthouse mobile stays at or above
   the ROADMAP baseline; typecheck/tests/build green.
M2 Platform adapter (web only): src/platform/ with the web implementation;
   every download, share, clipboard, and localStorage call in App.tsx and
   storage.ts goes through it; createShareUrl uses publicOrigin
   (VITE_PUBLIC_ORIGIN, default window.location.origin); share uses
   navigator.share when available, else the clipboard.
   Accept: no behaviour change on the web; all five exports (project, SVG,
   PNG, CSS tokens, DESIGN.md) and share links work as before; adapter
   unit tests with stubs; storage tests still cover old localStorage,
   share URLs, and project files; PWA precache list unchanged.
M3 Android shell: @capacitor/core, cli, android, filesystem, share,
   preferences, app, status-bar, splash-screen (justify each in the
   summary); capacitor.config.ts with webDir dist; native platform
   implementation; Android back button closes the open dialog, then exits;
   status bar and splash colours from the theme.
   Accept: a debug build runs on a physical mid-range Android phone; every
   export reaches the share sheet and can be saved; plates and My Plates
   survive restart and force-stop; share links point at publicOrigin;
   2D and 3D drags hold 60 fps in a recorded trace; context loss still
   falls back to 2D; the web build is unchanged.
M4 iOS shell: @capacitor/ios built on a Mac or cloud macOS runner; safe
   areas verified on a notched iPhone; exports save to Files and Photos;
   WebGL performance checked on an iPhone at least three years old.
   Accept: M3's criteria on iOS through a TestFlight internal build.
M5 Deep links: Universal Links and Android App Links for ?plate= URLs on
   the canonical domain; public/.well-known/apple-app-site-association and
   assetlinks.json served as application/json (vercel.json headers if
   needed); onOpenUrl decodes the plate and loads it like a web share link.
   Accept: a v5 link tapped in a messaging app opens the installed app on
   that plate on both platforms; v2–v4 links migrate; malformed links fall
   back to the local plate; without the app the link opens the web app.
M6 Store release: icon and splash sets generated from public/icon.svg
   (@capacitor/assets, dev dependency); one version number from
   package.json; release signing keys kept outside the repository; store
   listings, screenshots, "no data collected" privacy answers, content
   rating, review notes.
   Accept: a Play internal-testing build and a TestFlight build install
   from the stores; store listings are ready for review.

## Performance and verification
- AGENTS.md budgets apply on a mid-tier phone: 60 fps during drag, no
  React re-render per pointermove, idle renders on demand, DPR capped at 2.
- Rendering may use fewer volume slices on coarse pointers; palette
  sampling stays in core/ and must not change.
- Every milestone runs pnpm run typecheck, test, lint, and build. M3–M6
  add on-device checks, recorded in ROADMAP.md.

## Non-goals (this spec)
No React Native, Expo, Flutter, or native 3D renderer; no backend,
accounts, or cloud sync; no in-app purchases (Pro sizes stay hidden in the
apps until a billing spec exists); no push notifications; no tablet- or
desktop-specific native layouts beyond the responsive web layout; no
service worker inside the apps; no changes to colour maths or PlateState.
