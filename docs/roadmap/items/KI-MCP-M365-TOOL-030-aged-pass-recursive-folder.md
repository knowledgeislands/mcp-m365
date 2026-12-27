---
ki-id: KI-MCP-M365-TOOL-030
ki-area: TOOL
title: Aged pass, subfolders
ki-kind: deliver
ki-project: m365-routing
ki-priority: medium
ki-size: m
ki-assignee: work/ki.tools
ki-status: cancelled
ki-resolution: merged
ki-resolution-target: KI-MCP-M365-TOOL-034
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: null
ki-created-at: 2026-12-03T08:58:21Z
ki-updated-at: 2026-12-27T11:53:01Z
---

# KI-MCP-M365-TOOL-030: Aged pass, subfolders

## Goal

An aged rule can opt to include a named folder's subfolders, so one line such as H40 reaches every topic folder under `D12/04 Decide` without a line per topic, under the same engine guard in every subfolder.

## Context

Wicket (cairn.harbour) ran Harbour's rule H40 in report mode through `m365_email_routing_aged` on mcp-m365 0.11.0 at about 08:56 UTC on 3 December 2026, recorded in ki-cairn-harbour `d12/h40-report-hnr-2026-12-03.md`. Graph accepted the path-named folder filter that KI-MCP-M365-TOOL-024 added, on both `D12/04 Decide` and `D12/04 Decide/5G-EMERGE`. But a `folder:` term reads exactly the folder it names, by full path, and does not walk its subfolders: `folder:"D12/04 Decide"` reads only mail sitting directly in Decide, not mail in `D12/04 Decide/<TOPIC>`. For H40 to reach topic mail it needs one rule line per topic subfolder, plus the line for Decide itself, and a new topic folder silently falls outside the rule until someone adds its line.

## Boundary

- **In:** an opt-in recursive form for the aged pass's `folder:` term (a term form or a rule option, chosen at planning) that includes the named folder and its subfolders; the engine guard (read, unflagged, `move:` only, categories kept) applied in every subfolder read, as for any folder outside `_TRIAGE`; each subfolder read in its own window, as each named folder is now; a sensible depth or folder-count cap, reported when reached rather than silently truncating; a move target inside the walked tree not re-read in the same pass; tool description, user guide, lint and tests updated.
- **Out:** Harbour's D12 rule file and plan line H40 themselves; recursion for the inbound pass or `_TRIAGE` subfolders unless planning finds it free; the `idle:` age basis, which KI-MCP-M365-TOOL-024 settled; any mailbox, rule or credential change by capture.

## Pull

### Approach

Add an opt-in recursive form to the aged pass's `folder:` term, in the matcher and in the aged walk in `run.ts`: list the named folder's child folders through Graph, read each subfolder in its own window, and apply the existing engine guard (read, unflagged, `move:` only, categories kept) to every message read. Stop at a depth or folder-count cap and report it in the pass result. Skip a move target inside the walked tree when re-reading. The term form or rule option is chosen at planning.

### Acceptance

The full gate passes at 100% coverage. Tests prove a recursive rule reads the named folder and its subfolders, the guard refuses unread and flagged mail in every subfolder, the cap is reported, a move target inside the tree is not re-read, and rules without the opt-in route as before. Tool description, user guide and lint are updated.

### Dependencies

None blocks it. It pairs with KI-MCP-M365-TOOL-034, since Harbour's H40 needs both.

### Open questions

The term form or rule option for recursion, and the depth or folder-count cap, are settled at planning.

### Repositories

mcp-m365.

### Package

`work/ki.tools`, held by Ferris.

## Cancelled

Merged into KI-MCP-M365-TOOL-034, Aged pass extensions, in the 27 December 2026 roadmap consolidation (cairn.apex change 10): both extend the aged pass so H40 can move concluded topic mail, and they ship as one engine change. Its goal, context and boundary are folded there.

## Discussion

Adopted on Kris's H40-TOOL decision (cairn.harbour change 70), together with [KI-MCP-M365-TOOL-034](KI-MCP-M365-TOOL-034-aged-pass-conversation-activity.md), which ages a message from its conversation's last activity. Until it lands, H40 can be written as one line per topic subfolder. The report run also found H40 would move nothing yet, since filing the mail into topic folders reset `lastModifiedDateTime`; that is the `idle:` proxy behaving as documented, not this record's concern. **Rollout:** once it lands, cairn.harbour is told along the tree.
