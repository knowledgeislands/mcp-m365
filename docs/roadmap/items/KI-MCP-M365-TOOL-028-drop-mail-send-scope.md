---
ki-id: KI-MCP-M365-TOOL-028
ki-area: TOOL
title: Drop Mail.Send scope
ki-kind: deliver
ki-project: m365-routing
ki-priority: low
ki-size: s
ki-assignee: work/ki.tools
ki-status: done
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: 46a613c3452ffb6736fe0d8afc80b0916d6ffa79
ki-created-at: 2026-12-03T03:08:00Z
ki-updated-at: 2026-12-24T00:00:00Z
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

## Pull

### Approach

Remove `Mail.Send` from `M365_DEFAULT_SCOPES`, with a test that it is absent, and from the example environment file, the configuration and registration guides and `AGENTS.md`. The chezmoi entry and the fresh sign-in are Kris's.

### Acceptance

The full gate passes at 100% coverage and no default or documented scope list asks for `Mail.Send`.

### Dependencies

None.

### Open questions

None blocks the first step.

### Repositories

mcp-m365. chezmoi is Kris's side.

### Package

`work/ki.tools`, held by Ferris.

## Review

### Delivered

The server half of the boundary, on `main` (baseline `46a613c`) in commit `0480baf`, landed from branch `ferris/harbour-fixes`, with the changelog in `818b98c`, released as [v0.11.0](https://github.com/knowledgeislands/mcp-m365/releases/tag/v0.11.0). Not done here, as the brief kept them for Kris: the chezmoi entry's `MCP_M365_SCOPES` (it still lists `Mail.Send`, and the live mcporter entry with it), the fresh sign-in, and any release or `mcporter` restart.

### Change Summary

- `src/config/index.ts`: `Mail.Send` gone from `M365_DEFAULT_SCOPES`, with a comment saying why.
- `src/config/index.test.ts`: a test that neither the constant nor a default configuration carries it; the whitespace-parsing test no longer uses it as its example.
- `.env.example`, `docs/guides/user/configuration.md`: the default list without it. `docs/guides/user/azure-app-registration.md`: no longer in the permissions to add or the table, with a note to remove it from an older registration and sign in again. `AGENTS.md`: the scope summary says read/write, never send.
- `CHANGELOG.md`: under Removed in 0.11.0, with the sign-in note at the head of the release.

### Verification

In the worktree at the branch head, under `mise exec --`: `bunx biome check .` no errors (the one warning and one info, a schema-version note and a non-null assertion in `availability.test.ts`, are on `main` already); `bunx tsc -p tsconfig.json --noEmit` clean; `bunx knip` clean apart from `main`'s configuration hints; `bunx syncpack format --check` and `syncpack lint` clean; `bunx rumdl check .` clean; `bun run test:coverage` 1607 tests passed at 100% statements, branches, functions and lines; `bun run ki:test:smoke` built and passed with 49 tools. The installed `ki` CLI was not run, so `ki repo audit` is for the lander. No live Graph call was made.

### Outstanding concerns

- Until the chezmoi line changes and the server signs in again, the live token still holds `Mail.Send`: the hnr-mcp-m365 entry sets `MCP_M365_SCOPES` explicitly, so the new default does not reach it.

### Post-change review

The server's half of the goal holds; the whole goal holds once Kris's chezmoi change is applied and the account signs in again. Scope stayed inside the boundary.

### Mini recap

The default scopes no longer include `Mail.Send`. Waiting on Kris: the chezmoi line (CHEZMOI-NIGHT), then a fresh sign-in.

## Done

Accepted 24 December 2026 by Kris on the review packet above.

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

**Accepted 24 December 2026 (M365-SCOPE, Kris).** The delivery is accepted as it stands. The live sign-in still holds `Mail.Send` and `Contacts.Read`; Kris decided these go through the MCPorter configuration (chezmoi's `MCP_M365_SCOPES`), not the Microsoft app registration. That chezmoi change is not part of this record.
