---
ki-id: KI-MCP-M365-TOOL-026
ki-area: TOOL
title: Category colour update
ki-kind: deliver
ki-purpose: capability
ki-priority: high
ki-size: s
ki-assignee: work/ki.tools
ki-status: done
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: cff3e1186f7daeee4de9dfc7471e26638d08d828
ki-created-at: 2026-12-02T14:45:00Z
ki-updated-at: 2026-12-03T03:27:00Z
---

# KI-MCP-M365-TOOL-026: Category colour update

## Goal

The server can change the colour of an existing Outlook master category, so a caller can colour categories that already exist without deleting and recreating them, and the change can never create a category or touch a protected one.

## Context

Kris asked on 2 December 2026, through Wicket (cairn.harbour), for the HNR project categories to have colours. Wicket will colour `HNR/5G-EMERGE`, `HNR/BEACON`, `HNR/Bouygues`, `HNR/Merapar` and `HNR/Sky`, which already exist. At `cff3e11` the server can create a category with a colour (`m365_email_category_create`) and list categories with their ids and colours (`m365_email_categories_list`), both in `src/main/email/categorise.ts`, but cannot change an existing category's colour.

Graph updates a category with `PATCH /me/outlook/masterCategories/{id}` and a body carrying `color`, one of the `categoryColor` presets `none` and `preset0` to `preset24`. `displayName` cannot be changed after creation. The delegated permission is `MailboxSettings.ReadWrite`, the scope category create already needs; it is not in `M365_DEFAULT_SCOPES` but is configured on the HNR instance through `MCP_M365_SCOPES`.

## Boundary

- **In:** one tool in the email group, `m365_email_category_update`, at the `write` level like category create: the category named by `displayName` or by `id` (exactly one), and `color` validated by the same preset schema as create; an unknown category refused with nothing created; the protected list honoured; tests at 100% coverage, the smoke list, README, user guides and the changelog.
- **Out:** renaming a category, which Graph does not allow; deleting a category; colouring Harbour's five categories on the live HNR mailbox, which Wicket does once this is released; a release, version bump, `mcporter` restart or regenerated `src/generated` client.

## Pull

### Approach

Add `handleUpdateCategory` to `src/main/email/categorise.ts`: read `me/outlook/masterCategories`, find the category by id, or by name with an exact match first and then the one case-insensitive match, refuse an unknown or ambiguous name, run the protected-list guard on the name as Graph holds it, skip the write when the colour is already set, and otherwise `PATCH` the colour alone on the id Graph returned. Register it in `src/tools/email/index.ts` with `WRITE_IDEMPOTENT_REMOTE`, sharing one colour schema with create.

### Acceptance

The repository's full gate passes at 100% coverage, the smoke test lists the new tool, and tests prove that an unknown category and a protected one, named by name or by id, are refused with no write, and that the only body ever sent is `{ color }`.

### Dependencies

None.

### Open questions

None blocks the first step.

### Repositories

mcp-m365.

### Package

`work/ki.tools`, held by Ferris.

## Review

### Delivered

The approved boundary: one tool in the email group with tests, smoke list, README, user guides and changelog. Excluded as planned: renaming or deleting a category, colouring Harbour's five categories on the live mailbox, any release, version bump, `mcporter` restart, and the `src/generated` client, which is emitted from a running instance and already lagged `main` before this change. Baseline `cff3e1186f7daeee4de9dfc7471e26638d08d828`; delivered on branch `ferris/category-colour` in commit `83f948e`, unpushed.

- `m365_email_category_update` (`write`, `WRITE_IDEMPOTENT_REMOTE`): `displayName` or `id` (exactly one) and `color` (required, `none` or `preset0` to `preset24`, the same schema as category create). Returns `id`, `displayName`, `color`, `previousColor` and `changed`.

### Change Summary

- `src/main/email/categorise.ts`: `handleUpdateCategory` reads `me/outlook/masterCategories`, finds the category by id, or by name with an exact match first and then the single case-insensitive match, and refuses an unknown name or id, or a name matching several categories only without case, with nothing changed or created. It then runs `guardWrite` on the name as Graph holds it, so a protected category is refused whether named by name, by a case variant or by id, previews of a no-op included. If the colour is already set it returns `changed: false` with no write; otherwise it sends `PATCH me/outlook/masterCategories/{id}` with the body `{ color }` alone, on the id Graph returned, URL-encoded.
- `src/tools/email/index.ts`: registration, plus one `categoryColourSchema` now shared by create and update. `src/main/email/index.ts`: export. `scripts/smoke.ts`: one name (49 tools).
- `src/main/email/categorise.test.ts` (18 new tests) and `src/main/protected/guards.test.ts` (update by name and by id as guarded tools, and the refusal of an already-set colour).
- `README.md`, `docs/guides/user/configuration.md` (write level now 40 tools with 21 mutations, destructive 49, and recolouring among the protected refusals), `docs/guides/user/troubleshooting.md` (counts and the unknown-category message), `CHANGELOG.md` under Unreleased.
- Decisions: the annotation is `WRITE_IDEMPOTENT_REMOTE` rather than create's `WRITE_REMOTE`, since setting a colour converges; both derive `write`. The guard runs after the lookup, on Graph's name, so lookup by id cannot sidestep it; an unknown protected name therefore gets the unknown-category error rather than `PROTECTED_REFUSED`, and nothing is written either way. Failures go through the module's existing `failure` helper, as create and list do.
- Scope: `MailboxSettings.ReadWrite`, the delegated permission Graph documents for updating an `outlookCategory` and the one category create already needs. It is not in `M365_DEFAULT_SCOPES`; the HNR instance already requests it through `MCP_M365_SCOPES`, so nothing new is needed there.

### Verification

In the worktree at `83f948e`: `bunx tsc -p tsconfig.json --noEmit` clean; `bunx @biomejs/biome check .` no errors (the one warning and one info are on `main` already); `bun run test:coverage` 1563 tests passed at 100% statements, branches, functions and lines; `bun run ki:test:smoke` passed with 49 tools; `bunx rumdl check .` clean; `ki repo audit` adds no finding beyond `main`'s except this record's project-rollout warning and the branch being ahead of `origin/main`. `main`'s existing failures (three roadmap titles over four words, dependencies past the adoption window) are unchanged. No live Graph call was made.

### Outstanding concerns

- Graph behaviour is verified against Microsoft's documented shapes only, not a live mailbox: that `PATCH` on a master category accepts `{ color }` alone and returns the updated category. If Graph returned no body, the result reports the requested colour.
- The master category list is read in one `GET` without following `@odata.nextLink`, as `m365_email_categories_list` already does; Graph does not page this collection in practice.
- `ki-project` is absent, as on every other record here.

### Post-change review

The goal holds: an existing category's colour changes with a body carrying only `color`, an unknown category is refused with no write, and a protected one is refused by name, case variant or id, proved by tests that inspect every non-`GET` call. Scope stayed inside the boundary. Regression risk is low: create changed only to share the colour schema, and the guard-test mock gained a master-category list. Ready for acceptance; Wicket's first live use after release is the real check of the Graph shape.

### Mini recap

`m365_email_category_update` landed on `ferris/category-colour` with full tests, docs and the smoke list, at 100% coverage and a clean gate, with no new permission and no live calls. Concerns are the unverified live `PATCH` shape and the unpaged master list, both shared with the existing category tools.

## Done

Accepted by Kris on 3 December 2026, at 03:22 UTC, through Loreward (ACCEPT-DELIVERED a), against the Review above. It has been live in hnr-mcp-m365 since the mcporter daemon restarted on 3 December.

## Discussion

### Origin

Requested by Wicket (cairn.harbour) through Ferris on 2 December 2026. **Rollout:** once released and the hnr-mcp-m365 instance restarted, cairn.harbour is told along the tree so Wicket can colour the five categories.
