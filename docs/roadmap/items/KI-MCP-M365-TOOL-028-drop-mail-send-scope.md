---
ki-id: KI-MCP-M365-TOOL-028
ki-area: TOOL
title: Drop Mail.Send scope
ki-project: m365-routing
ki-priority: low
ki-size: s
ki-assignee: work/ki.tools
ki-status: triage
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: null
ki-created-at: 2026-12-03T03:08:00Z
ki-updated-at: 2026-12-03T07:19:08Z
---

# KI-MCP-M365-TOOL-028: Drop Mail.Send scope

## Goal

mcp-m365 no longer asks Microsoft Graph for `Mail.Send`. The server's default scopes and mcporter's `MCP_M365_SCOPES` both leave it out, so a token cannot send mail.

## Context

The mail tools are draft-only, and no mcp-m365 tool sends. No bot sends mail in Kris's name. Yet `Mail.Send` is still requested in two places, both as of 3 December 2026:

- `M365_DEFAULT_SCOPES` in `src/config/index.ts`;
- the hnr-mcp-m365 entry's `MCP_M365_SCOPES` in chezmoi's `.chezmoidata/mcp-servers.yaml`, at line 92 (chezmoi `258923b5`).

Holding the scope only widens what a token can do. This is the last part of SEND-SCOPE. ki.tools held it as MAIL-SEND-SCOPE in Kris's open gates on the tools (13), and it moved here when ki.tools was regrouped for delivery on 3 December 2026.

## Boundary

- **In:**
  - `Mail.Send` removed from `M365_DEFAULT_SCOPES`, with tests at 100% coverage and the changelog;
  - the same scope removed from the chezmoi entry, shown to Kris as a `chezmoi diff` and applied only on his word;
  - the sign-in again, so that the new token is consented without it.
- **Out:**
  - any other scope;
  - a release or `mcporter` restart without Kris's word.

## Discussion

This open question moved here from ki.tools' Kris's open gates on the tools (13) when ki.tools was regrouped for delivery on 3 December 2026. It waits on this record until the work is picked up.

**MAIL-SEND-SCOPE: drop `Mail.Send` from mcporter's m365 scopes?**

- **Context.** No bot sends mail in Kris's name, and nothing calls a send tool.
- **Query.** Should `Mail.Send` be removed from `MCP_M365_SCOPES` in chezmoi and applied, with the server's default list following?
- **Options.**
  - a) (recommended, confidence high: nothing uses the scope, and holding it only widens what a token can do) Yes.
  - b) Keep it.

Benefit: low · Cascade: contained · Confidence: high · Waits on: none

**Decided overnight, 3 December 2026, under Kris's overnight grant:** a, high confidence: nothing uses the scope, and holding it only widens what a token can do. The server's default list changes in this record's run. The chezmoi line is pushed and applied only on Kris's word, which the grant does not reach, so it is part of CHEZMOI-NIGHT in ki.tools' Kris's open gates on the tools (13), with the other overnight chezmoi changes.
