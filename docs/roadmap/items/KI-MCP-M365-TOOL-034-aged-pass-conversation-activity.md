---
ki-id: KI-MCP-M365-TOOL-034
ki-area: TOOL
title: Aged pass extensions
ki-kind: deliver
ki-project: m365-routing
ki-priority: medium
ki-size: m
ki-assignee: work/ki.tools
ki-status: cancelled
ki-resolution: obsolete
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: null
ki-created-at: 2026-12-10T01:19:00Z
ki-updated-at: 2026-12-27T13:39:13Z
---

# KI-MCP-M365-TOOL-034: Aged pass extensions

## Goal

An aged rule can age a message from its conversation's last activity, so Harbour's H40 moves concluded topic mail from `D12/04 Decide` to `D12/10 Deposit` once the conversation has gone quiet. Filing a message must not restart its clock.

An aged rule can also opt to include a named folder's subfolders, so one H40 line reaches every topic folder under `D12/04 Decide` under the same engine guard.

## Context

Taking Wicket's recommendation (cairn.harbour [D12 on the HNR mailbox (70)](https://github.com/krisb/ki-cairn-store/blob/main/work/cairn/cairn.harbour/70-d12-hnr-mailbox.change.md), 7.1, gap 6): Ferris changes the aged pass to scan the D12 boxes and to age a conversation from its last activity, with the change reviewed before it ships.

Ferris verified the current behaviour on mcp-m365 0.12.0 on 9 December 2026:

- the pass reads the named folder once and does not descend into its subfolders;
- `idle:Nd` counts Graph's last-modified time, which any change resets, filing included;
- `age:Nd` counts from received time.

H40 therefore matched nothing in the 3 December report run. Until this record lands, Wicket sweeps concluded mail by hand.

Aged pass, subfolders (folded in from KI-MCP-M365-TOOL-030). An aged rule can opt to include a named folder's subfolders, so one line such as H40 reaches every topic folder under `D12/04 Decide` without a line per topic, under the same engine guard in every subfolder. Wicket (cairn.harbour) ran Harbour's rule H40 in report mode through `m365_email_routing_aged` on mcp-m365 0.11.0 at about 08:56 UTC on 3 December 2026, recorded in ki-cairn-harbour `d12/h40-report-hnr-2026-12-03.md`. Graph accepted the path-named folder filter that KI-MCP-M365-TOOL-024 added, on both `D12/04 Decide` and `D12/04 Decide/5G-EMERGE`. But a `folder:` term reads exactly the folder it names, by full path, and does not walk its subfolders: `folder:"D12/04 Decide"` reads only mail sitting directly in Decide, not mail in `D12/04 Decide/<TOPIC>`. For H40 to reach topic mail it needs one rule line per topic subfolder, plus the line for Decide itself, and a new topic folder silently falls outside the rule until someone adds its line.

## Boundary

- **In:**
  - a new age predicate beside `idle:` and `age:`, for example `quiet:Nd`, whose final name is chosen at planning: true when the newest message of the message's conversation is at least N days old;
  - first, a probe of Graph's support (`conversationId` filtering, and the newest `receivedDateTime` or `sentDateTime` across folders, Sent Items included);
  - one extra read per distinct conversation per pass, cached within the pass;
  - the engine guard unchanged (read, unflagged, `move:` only, categories kept);
  - tool description, user guide, lint and tests updated.
  - an opt-in on an aged rule to include a named folder's subfolders, each under the same engine guard;
- **Out:**
  - Harbour's rule file and H40's line;
  - deleting mail;
  - any mailbox, rule or credential change by capture.

## Pull

### Approach

Probe Graph first for `conversationId` filtering and for the newest `receivedDateTime` or `sentDateTime` across folders, Sent Items included. Then add an age predicate beside `idle:` and `age:` in the parser, matcher and types, true when the newest message of the conversation is at least N days old. Read once per distinct conversation per pass and cache within the pass. Leave the engine guard unchanged.

### Acceptance

The full gate passes at 100% coverage. Tests prove the predicate measures from the conversation's newest message, that filing a message does not restart its clock, that one read serves each conversation per pass, and that the guard still refuses unread and flagged mail. Tool description, user guide and lint are updated.

### Dependencies

None blocks it. Harbour's H40 needs both the conversation-age predicate and the subfolder opt-in, so they land together.

### Open questions

The final predicate name (for example `quiet:Nd`) and whether Graph supports the cross-folder conversation read are settled at planning, by the probe.

### Repositories

mcp-m365.

### Package

`work/ki.tools`, held by Ferris.

## Cancelled

HNR mail no longer runs the D12 idle-age sweeps, so neither the conversation-age predicate nor the subfolder opt-in for the H40 sweep is needed.

## Discussion

The subfolder opt-in was once a record of its own, KI-MCP-M365-TOOL-030, kept apart so each change was reviewed on its own; it was folded in here in the 27 December 2026 consolidation (cairn.apex change 10), since H40 needs both, and each half still gets its own review step in the package. A wrong move is undone by moving the mail back. **Rollout:** when this lands, Wicket is told along the tree, and H40 runs in report mode before it runs live.
