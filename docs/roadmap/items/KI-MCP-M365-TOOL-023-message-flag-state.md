---
ki-id: KI-MCP-M365-TOOL-023
ki-area: TOOL
title: Message flag state
ki-kind: deliver
ki-project: m365-routing
ki-priority: medium
ki-size: s
ki-assignee: work/ki.tools
ki-status: done
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: be681d4e8f298991122bc9f662bd9305e3569416
ki-created-at: 2026-11-28T01:56:00Z
ki-updated-at: 2026-12-03T09:27:52Z
---

# KI-MCP-M365-TOOL-023: Message flag state

## Goal

The message read, list and search tools return each message's follow-up flag, Graph's `flag` with its `flagStatus`, so a caller can tell flagged, complete and unflagged mail apart.

## Context

Wicket (cairn.harbour) found on 28 November 2026 that Harbour's triage Decide rule (D12) needs the flag state, and the read and list tools do not give it. In mcp-m365 0.10.0 (045a030), `src/config/index.ts` defines `EMAIL_SELECT_FIELDS` (line 77), which `m365_email_messages_list` (`src/main/email/list.ts`) and `m365_email_messages_search` (`src/main/email/search.ts`) select, and `EMAIL_DETAIL_FIELDS` (line 79), which `m365_email_message_get` (`src/main/email/read.ts`) selects; neither includes `flag`. List and search pass Graph's `items` through in `structuredContent`, so the field would surface there once selected; read returns text only and would need the flag in its formatted output. The routing engine already selects and normalises it (`TRIAGE_SELECT_FIELDS` and `FLAG_STATUS` in `src/main/triage/message.ts`), which a fix can follow.

## Boundary

- **In:** `flag` in `EMAIL_SELECT_FIELDS` and `EMAIL_DETAIL_FIELDS`; the flag status in the read tool's output and in list and search results, with the output schemas and fixtures updated.
- **Out:** setting or clearing a flag, which is a write tool of its own; Harbour's D12 rule itself.

## Pull

### Approach

Add `flag` to `EMAIL_SELECT_FIELDS` and `EMAIL_DETAIL_FIELDS`. A small `src/main/email/flag.ts` reads `flag.flagStatus`, gives list and search a text marker, and declares an item schema naming `flag`, which the list and search output schemas use. The read tool prints a `Flag:` line.

### Acceptance

The full gate passes at 100% coverage; tests prove the field is selected, passed through in `structuredContent`, marked in text and printed by the read tool.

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

The approved boundary, on `main` (baseline `46a613c`) in commit `6936427`, landed from branch `ferris/harbour-fixes`, with the release in `818b98c`, released as [v0.11.0](https://github.com/knowledgeislands/mcp-m365/releases/tag/v0.11.0). Excluded as planned: no tool sets or clears a flag, and Harbour's D12 rule is untouched.

### Change Summary

- `src/config/index.ts`: `flag` in both select lists.
- `src/main/email/flag.ts` (new): `flagStatusOf`, `flagMarker` and `emailItemSchema`, exported from `src/main/email/index.ts`.
- `m365_email_messages_list` and `m365_email_messages_search`: each item keeps Graph's raw `flag` (`flagStatus` flagged, complete or notFlagged, plus any dates Graph sends) in `structuredContent`; the output schemas declare `items` as `emailItemSchema`, still permissive; the text listing adds `[FLAGGED]` or `[COMPLETE]` after `[UNREAD]`.
- `m365_email_message_get`: a `Flag: <flagStatus>` line after `Importance:`, omitted when Graph sends no flag.
- Tool descriptions and README rows name the flag. Tests in `flag.test.ts` (new), `list.test.ts`, `search.test.ts` and `email-handlers.test.ts`.
- Choices: list and search keep Graph's own value, `notFlagged`, rather than the routing engine's `unflagged`, since they pass Graph items through everywhere else; the item schema stays loose so no existing field is dropped.

### Verification

In the worktree at the branch head, under `mise exec --`: `bunx biome check .` no errors (the one warning and one info, a schema-version note and a non-null assertion in `availability.test.ts`, are on `main` already); `bunx tsc -p tsconfig.json --noEmit` clean; `bunx knip` clean apart from `main`'s configuration hints; `bunx syncpack format --check` and `syncpack lint` clean; `bunx rumdl check .` clean; `bun run test:coverage` 1607 tests passed at 100% statements, branches, functions and lines; `bun run ki:test:smoke` built and passed with 49 tools. The installed `ki` CLI was not run, so `ki repo audit` is for the lander. No live Graph call was made.

### Outstanding concerns

- The recorded integration fixture (`fixtures/recordings/m365-integration.ndjson`) was not re-recorded, since that needs a live mailbox; replay still passes on the old shape because the new field is additive.
- The regenerated mcporter client was built from this branch's server, not the live one; its header names the scratch configuration it was generated from.

### Post-change review

The goal holds: read, list and search all let a caller tell flagged, complete and unflagged mail apart. Scope stayed inside the boundary, and the change is additive.

### Mini recap

Message flag state now comes back from read, list and search. Ready for acceptance; it is released in v0.11.0, so cairn.harbour can now be told.

## Done

Accepted 3 December 2026 by Kris on the review packet above.

## Discussion

Touches the same select constants as KI-MCP-M365-TOOL-021's `conversationId`, so the two may plan together. **Rollout:** once it lands, cairn.harbour is told along the tree. Captured as triage for Kris to adopt or cancel.

### Acceptance

SIGNOFF-QUICK a, sign-off bundle 1, Kris's voice room, 09:24 GMT.
