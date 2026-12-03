---
ki-id: KI-MCP-M365-TOOL-029
ki-area: TOOL
title: Sent pass and logging
ki-project: m365-routing
ki-priority: medium
ki-size: m
ki-assignee: work/ki.tools
ki-status: triage
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: null
ki-created-at: 2026-12-03T07:44:00Z
ki-updated-at: 2026-12-03T07:44:00Z
---

# KI-MCP-M365-TOOL-029: Sent pass and logging

## Goal

SENT-PASS: mcp-m365 gains a sent pass and forward-match logging, so the Sent Items routing that waits on it can follow: "Sent Items stays at zero by rule: sent mail is filed to the archive matching its conversation's folder, and sent meeting responses are removed at once."

## Context

Kris asked on 5 November 2026, under EMAIL-ENGINE a, for this engine change to be held with the mail engine's owner; personal.reg.assistant-terra relayed it as ATER-031 (21:22 GMT) in Principal `+/_WORK/ki.sop.main/messages.md`. It was first held on tools-ki's roadmap and moved here on Kris's word on 3 December 2026 (TOOLS-MERGE-178 a, REGROUP-BATCH, through Loreward), since mcp-m365 is where the change lands. ATER-031's text for this part:

> (1) SENT-PASS, the sent pass and forward-match logging in `mcp-m365`, with the Sent Items routing that follows it. Goal: "Sent Items stays at zero by rule: sent mail is filed to the archive matching its conversation's folder, and sent meeting responses are removed at once." Context: Formerly PERSONAL-ASSISTANT-M365-002, and before that HNR-PRINCIPAL-KM-065. Kris, SENT-TRIAGE a, 28 October 2026, and SENT-RESPONSES as changed on 1 November 2026: "If the replies, they're done, right? They can just be deleted." Invitations and cancellations are left alone. The rule lines wait for the mail-engine owner (`ki`) to land the sent pass and forward-match logging (SENT-PASS). […] Kris kept Sent Items routing (about 23:22 GMT: "Keep") and the shadow review (about 23:24 GMT: "Keep") on 1 November 2026, as taken in the hnr.reg.email-routing decisions log.

Until the sent pass lands, hand passes keep Sent Items at zero. Once it lands, HNR rule lines go through the routing queue to file sent mail to its conversation's archive and remove sent meeting responses at once.

## Boundary

- **In:** a sent pass over Sent Items that files sent mail to the archive matching its conversation's folder and removes sent meeting responses, leaving invitations and cancellations alone; forward-match logging, recording what the pass matches.
- **Out:** the HNR rule lines themselves, which go through the routing queue; any mailbox, rule or credential change by capture.

## Discussion

Captured as triage for Kris to adopt or cancel. The Sent Items rule lines wait on this record.
