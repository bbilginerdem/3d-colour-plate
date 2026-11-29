---
name: update-dependencies
description: Safely ship dependency updates or feature work: confirm scope, run ncu when relevant, fix breaking changes, run pnpm lint/typecheck/tests/build, review production Lighthouse for major UI changes, and create a clear commit only when authorized. Use for dependency upgrades, feature milestones, bug fixes, package migrations, peer dependency conflicts, or requests like “update packages”, “ncu -u”, and “commit all current changes”.
---

# Ship Dependencies and Feature Work Safely

## Overview

Ship dependency updates and feature work deliberately, repair breaking changes, prove the result with automated and real-user-flow checks, and report evidence. Preserve existing work and never bypass safety gates.

## 1. Preflight

1. Read `AGENTS.md`, `package.json`, workspace files, lockfiles, CI configuration, and repository instructions.
2. Identify the lockfile owner and use its package manager. For this project, use pnpm; do not mix npm and pnpm installs.
3. Run `git status --short --branch` and inspect relevant diffs.
4. Stop and ask how to proceed if unrelated or uncommitted work would be overwritten. Never discard it.
5. Record the current commit, Node version, package-manager version, and available scripts.
6. Establish a baseline before upgrading:
   - `pnpm run lint`
   - `pnpm run typecheck`
   - `pnpm run test`
   - `pnpm run build`
   - `pnpm audit`
7. Distinguish pre-existing failures from upgrade regressions.
8. For major UI, framework, routing, rendering, or build-tool changes, capture a production Lighthouse baseline on mobile and desktop.

## Feature Work Mode

1. Confirm the requested feature, milestone, or bug fix and its acceptance criteria.
2. Read the active spec and repository rules, then output a short file-level plan and risks before editing.
3. Implement only the requested scope. Do not start later milestones or unrelated refactors.
4. Exercise the complete critical user flow in a visible browser when the UI changes.
5. Verify persistence, keyboard access, responsive layout, reduced-motion behavior, and console errors.
6. Run production Lighthouse for material UI, rendering, bundle-size, or runtime-performance changes.
7. When the user authorizes “all current changes”, review concurrent work and include it only after confirming it belongs in the commit. Otherwise stage specific files.

## 2. Inspect and Upgrade

1. Run `ncu` or `npx npm-check-updates` to inspect available updates.
2. When requested, run `ncu -u` or `npx npm-check-updates -u`.
3. Review major-version changes, engine requirements, peer dependencies, and official migration guides before installing.
4. Install with the project package manager, normally `pnpm install`.
5. Keep the lockfile synchronized and inspect its diff.
6. Resolve peer or engine conflicts explicitly. Do not use `--force`, ignore-scripts, or unsupported pins merely to silence errors.
7. If an all-at-once upgrade is unsafe, revert selected package ranges to targeted versions and document why.

## 3. Repair Breaking Changes

1. Read the official migration/release notes for each major upgrade.
2. Apply official codemods when available.
3. Update renamed APIs, changed defaults, configuration schemas, types, and removed exports.
4. Remove obsolete compatibility shims when the upgraded version makes them unnecessary.
5. Re-run the narrowest relevant test first, then the complete verification suite.
6. Exercise changed user flows in a visible browser when the UI is affected. Verify persistence, keyboard access, reduced motion, mobile layout, and console errors.
7. If the Browser panel or required device is unavailable, report the blocker instead of claiming visual success.

## 4. Required Verification

Run every script that exists and report missing scripts explicitly:

```bash
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
pnpm audit
```

Do not report completion while a required gate fails.

## 5. Lighthouse Gate

Run production Lighthouse when an upgrade materially affects UI frameworks, Vite/build output, CSS, routing, Three.js/WebGL, bundle size, or runtime performance.

1. Build the production bundle.
2. Serve it with the production preview command.
3. Audit mobile and desktop.
4. Include performance, accessibility, best practices, and SEO.
5. Compare against the baseline and fix application-owned regressions.
6. Separate environment-only findings, such as localhost HTTPS warnings or injected security scripts, from real defects.
7. Save reports outside the repository or in an ignored temporary directory unless the user requests committed reports.

## 6. Commit Only When Authorized

1. Commit only when the user explicitly asks for a commit or push.
2. Re-check `git status`, staged/unstaged diffs, and recent commit style.
3. Stage only intended files. When the user explicitly authorizes all current changes, stage the reviewed complete set. Never include secrets, credentials, or unexplained generated artifacts.
4. Use a concise Conventional Commit message and explain important behavior changes or migrations in the body.

Examples:

```text
feat(preview): add expanded context preview and designer handoff exports

Add desktop/mobile preview modes, palette use-case guidance, Shadcn theme
generation, and DESIGN.md export while preserving the local-first workflow.
```

```text
chore(deps): update React and Vite to current major versions

Migrate the app entry point and PWA configuration to the new APIs.
Keep the existing local-first storage behavior and verify the full
colour-plate workflow after the upgrade.
```

5. Never amend a published commit, skip hooks, force-push, or push unless explicitly authorized.
6. After an authorized commit or push, verify repository status and check for configured upstream/app updates when available. Never publish an app update without separate approval.

## 7. Rollback Safety

1. Prefer targeted edits, a new fix commit, or an explicit revert commit.
2. Do not use `git reset --hard`, `git clean`, branch deletion, or force-push as shortcuts.
3. Preserve unrelated changes and ask before any destructive recovery action.
4. Report the failed upgrade, restored versions, remaining blocker, and next safe step.

## 8. Final Report

Report:

- Features or packages delivered and anything intentionally held back.
- Breaking changes and migrations applied.
- Lint, typecheck, test, build, and audit results.
- Browser flows exercised and any unavailable surface.
- Lighthouse before/after scores and remaining environment-only findings.
- Commit hash and push status, only when created or performed.
- Deferred work, risks, and recommended follow-up.
