---
ki-id: KI-MCP-M365-TOOL-026
ki-area: TOOL
title: Category colour update
ki-kind: deliver
ki-purpose: capability
ki-priority: high
ki-size: s
ki-assignee: work/ki.tools
ki-horizon: now
ki-status: in-progress
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: cff3e1186f7daeee4de9dfc7471e26638d08d828
ki-created-at: 2026-12-02T13:20:00Z
ki-updated-at: 2026-12-02T13:20:00Z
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

## Discussion

### Origin

Requested by Wicket (cairn.harbour) through Ferris on 2 December 2026. **Rollout:** once released and the hnr-mcp-m365 instance restarted, cairn.harbour is told along the tree so Wicket can colour the five categories.
