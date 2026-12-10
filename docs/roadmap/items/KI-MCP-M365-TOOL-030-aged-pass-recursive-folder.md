---
ki-id: KI-MCP-M365-TOOL-030
ki-area: TOOL
title: Aged pass, subfolders
ki-kind: deliver
ki-project: m365-routing
ki-priority: medium
ki-size: m
ki-assignee: work/ki.tools
ki-horizon: next
ki-status: draft
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: null
ki-created-at: 2026-12-03T08:58:21Z
ki-updated-at: 2026-12-10T01:35:00Z
---

# KI-MCP-M365-TOOL-030: Aged pass, subfolders

## Goal

An aged rule can opt to include a named folder's subfolders, so one line such as H40 reaches every topic folder under `D12/04 Decide` without a line per topic, under the same engine guard in every subfolder.

## Context

Wicket (cairn.harbour) ran Harbour's rule H40 in report mode through `m365_email_routing_aged` on mcp-m365 0.11.0 at about 08:56 UTC on 3 December 2026, recorded in ki-cairn-harbour `d12/h40-report-hnr-2026-12-03.md`. Graph accepted the path-named folder filter that KI-MCP-M365-TOOL-024 added, on both `D12/04 Decide` and `D12/04 Decide/5G-EMERGE`. But a `folder:` term reads exactly the folder it names, by full path, and does not walk its subfolders: `folder:"D12/04 Decide"` reads only mail sitting directly in Decide, not mail in `D12/04 Decide/<TOPIC>`. For H40 to reach topic mail it needs one rule line per topic subfolder, plus the line for Decide itself, and a new topic folder silently falls outside the rule until someone adds its line.

## Boundary

- **In:** an opt-in recursive form for the aged pass's `folder:` term (a term form or a rule option, chosen at planning) that includes the named folder and its subfolders; the engine guard (read, unflagged, `move:` only, categories kept) applied in every subfolder read, as for any folder outside `_TRIAGE`; each subfolder read in its own window, as each named folder is now; a sensible depth or folder-count cap, reported when reached rather than silently truncating; a move target inside the walked tree not re-read in the same pass; tool description, user guide, lint and tests updated.
- **Out:** Harbour's D12 rule file and plan line H40 themselves; recursion for the inbound pass or `_TRIAGE` subfolders unless planning finds it free; the `idle:` age basis, which KI-MCP-M365-TOOL-024 settled; any mailbox, rule or credential change by capture.

## Discussion

Adopted on Kris's H40-TOOL a (10 December 2026, cairn.harbour change 70), together with [KI-MCP-M365-TOOL-034](KI-MCP-M365-TOOL-034-aged-pass-conversation-activity.md), which ages a message from its conversation's last activity. Until it lands, H40 can be written as one line per topic subfolder. The report run also found H40 would move nothing yet, since filing the mail into topic folders reset `lastModifiedDateTime`; that is the `idle:` proxy behaving as documented, not this record's concern. **Rollout:** once it lands, cairn.harbour is told along the tree.
