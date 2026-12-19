---
ki-id: KI-MCP-M365-TOOL-033
ki-area: TOOL
title: Flag times on reads
ki-kind: deliver
ki-project: m365-routing
ki-priority: medium
ki-size: s
ki-assignee: work/ki.tools
ki-status: done
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: b572e63eb147a1a61dfb2c142e1c275f9a3b58fa
ki-created-at: 2026-12-06T09:00:00Z
ki-updated-at: 2026-12-19T12:00:00Z
---

# KI-MCP-M365-TOOL-033: Flag times on reads

## Goal

Every mail read tool returns the follow-up flag: `flagStatus`, with `dueDateTime` and `completedDateTime` where set, additively.

## Context

cairn.harbour change 70, D12 HNR mailbox, section 7.2, gap 3. KI-MCP-M365-TOOL-023 selected `flag` for `m365_email_messages_list`, `_search` and `m365_email_message_get`, with `flagStatus` in the text output. Remaining: `m365_email_messages_delta` selected no `flag`, and the read tool's text and the output schemas omitted the due and completed times. The routing triage and aged passes already read the flag into their records for matching and do not list messages' flags in their results, so they are unchanged.

## Boundary

- **In:** `flag` in the delta select and its change items; due and completed times in the read tool's text and in the list and search item schema; tool descriptions; tests.
- **Out:** the routing tools' result shapes; setting flags, which `mark:` rules already do.

## Pull

### Approach

Add `flag` to `DELTA_SELECT_FIELDS` and to each non-removed change through `flagOf` in `src/main/email/flag.ts`, which omits the field when Graph sent no status. The list and search items pass Graph's whole `flag` object through, so the schema now names the two times. The read text gains `Flag due:` and `Flag completed:` lines only where set. Every change is additive.

### Acceptance

The full gate passes; tests cover the delta select and output with and without a flag, the read text with times, and the schema.

### Dependencies

None.

### Open questions

None.

### Repositories

mcp-m365.

### Package

`work/ki.tools`, held by Ferris.

## Review

### Delivered

The approved boundary, on `main` (baseline `b572e63`), landed in one commit, `738f00c`. No live Graph call was made.

### Change Summary

- `src/main/email/flag.ts`: `flagTimeOf`, `flagOf`, and the due and completed times in the item schema.
- `src/main/email/delta.ts`: `flag` selected and returned on each change.
- `src/main/email/read.ts`: `Flag due:` and `Flag completed:` lines where set.
- `src/tools/email/index.ts`: descriptions; tests in the matching `*.test.ts` files.

### Verification

Under `mise exec --`: biome, tsc, knip, rumdl clean; `bun run test:coverage` 1616 tests passed at 100%; `bun run ki:test:smoke` passed with 49 tools. Re-run at HEAD `606b3cb`: `bun run test` 51 files, 1616 tests passed; coverage 100% (4239/4239 statements, 2899/2899 branches); smoke passed with 49 tools.

### Outstanding concerns

- The routing triage and aged results list no per-message flag, so they are unchanged.

### Post-change review

The goal holds and scope stayed inside the boundary.

### Mini recap

Every mail read tool now returns the flag, with due and completed times where set.

## Done

Accepted 19 December 2026 by Kris, on a question card through Kitteth, after an independent review by Kitteth's reviewer that passed the record against its code and tests.

## Discussion

Raised by Kris through cairn.harbour change 70, section 7.2.
