---
ki-id: KI-MCP-M365-TOOL-031
ki-area: TOOL
title: Protected list gaps
ki-kind: deliver
ki-project: m365-routing
ki-priority: medium
ki-size: m
ki-assignee: work/ki.tools
ki-status: triage
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: null
ki-created-at: 2026-12-04T09:10:00Z
ki-updated-at: 2026-12-04T09:10:00Z
---

# KI-MCP-M365-TOOL-031: Protected list gaps

## Goal

mcp-m365 enforces D12's protected labels everywhere a change could reach them: the rule tools touch only rules D12 manages, named with the `D12` prefix; report-mode routing and the rule lint show what the protected list would refuse; and deleting a folder is refused when a protected folder sits beneath it.

## Context

ki.guilds' Skills-refresh proposals (20), consequence 1, routed PROTECTED-LABELS to ki.tools as "the mail servers enforce D12's protected labels (PROTECTED-LABELS)" ([store `d3c2ad9a`](https://github.com/krisb/ki-cairn-store/blob/d3c2ad9a/work/ki/ki.guilds/20-skills-refresh-proposals.change.md#73-consequences)), handed to Ferris under ki.summit's Regroup for delivery (35), step 3. As raised on 6 to 7 November 2026 (personal.reg.inbox-terra MSG-9c1f7a35): "a declared list of protected mail labels no tool call may change, such as Gmail `Z_ARCHIVE/` and `Z_ARCHIVE/Legal Matters`, in the routing and in mcp-gsuite and mcp-m365; every filter or rule D12 manages carries a `D12` prefix (GD12-SWEEP)".

Most of it has landed. `b9a3c15` (22 November 2026) added the per-account list named by `MCP_M365_PROTECTED_FILE`, folders held by id with their subfolders and categories by name, checked by every mail-changing tool before Graph, previews included, refusing with `PROTECTED_REFUSED` and no override, and `m365_email_protected_list`; rules, categories and search folders followed in `7ebff50`, `4a839ec`, `7e78923` and `83f948e`, and KI-MCP-M365-TOOL-022 fixed the lookups' concurrency. Checked at `main` on 4 December 2026, four gaps remain:

1. **No `D12` prefix rule:** `m365_email_rule_create`, `_update`, `_delete` and `m365_email_rules_reorder` act on any inbox rule, D12's or not.
2. **Report-mode routing is blind to the list:** `src/main/triage/run.ts` resolves it only when `mode === 'live'`, so a report-mode triage or aged pass shows moves the live pass will refuse, such as the aged moves into `_ARCHIVE`; `m365_email_routing_lint` and `m365_email_routing_drift` never check rule lines against it.
3. **A parent folder's deletion is not checked:** `m365_email_folder_delete` looks only at the folder it is given, so deleting an unprotected parent would take a protected subfolder with it. Nothing bites today, since `_ARCHIVE` itself is the entry.
4. **Categories cannot be protected as a tree:** a category entry matches one exact name.

## Boundary

- **In:** the four gaps, with tool descriptions, the user guide and tests; for gap 1, how a D12 rule is recognised by its `D12` prefix and what the rule tools do with any other rule.
- **Out:** the protected list's contents, which chezmoi keeps in `~/.config/ki/mail-protected/`; Harbour's D12 rule file; mcp-gsuite's gaps, KI-MCP-GSUITE-TOOL-013; the D12 skill's wording, which the backpack owns.

## Discussion

Captured as triage for Kris to adopt or cancel. Planning settles whether gap 1 refuses a non-D12 rule outright or needs an explicit flag, and whether gap 4 is wanted at all.
