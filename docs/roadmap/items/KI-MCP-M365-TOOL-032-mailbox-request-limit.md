---
ki-id: KI-MCP-M365-TOOL-032
ki-area: TOOL
title: Shared mailbox request limit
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

# KI-MCP-M365-TOOL-032: Shared mailbox request limit

## Goal

However many mail operations run at once, mcp-m365 sends Microsoft Graph at most 4 concurrent requests per mailbox, so large moves are not throttled.

## Context

cairn.harbour change 70, D12 HNR mailbox, section 7.2, gap 2. KI-MCP-M365-TOOL-022 fixed `LOOKUP_CONCURRENCY` at 4 and added `Retry-After` retries, which honour both delta-seconds and HTTP dates. Two gaps remained: `CHILD_FETCH_CONCURRENCY` in `src/main/email/folder-utils.ts` was 5, and each fan-out had its own limit, so two operations running together (a protected-list lookup beside a folder walk) could still exceed 4.

## Boundary

- **In:** a per-mailbox semaphore in `callGraphAPI`, shared by every caller; `CHILD_FETCH_CONCURRENCY` at 4; tests.
- **Out:** `$batch`; changing retry or `Retry-After` handling, which was checked and is correct.

## Pull

### Approach

`callGraphAPI` runs each request through `withMailboxSlot`, keyed by Graph endpoint (one server holds one mailbox), with `MAX_MAILBOX_CONCURRENCY = 4`. The slot is held for the request alone and handed straight to the next waiter on release, so a throttle wait never blocks other calls and a failed request frees its slot. The fan-out constants stay as per-operation limits, no higher than 4.

### Acceptance

The full gate passes; tests prove one operation and two overlapping operations never exceed 4 in flight, that a failed request frees its slot, and that a throttle wait holds none.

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

The approved boundary, on `main` (baseline `b572e63`), landed in one commit, `819b713`. No live Graph call was made.

### Change Summary

- `src/main/graph-client/index.ts`: `withMailboxSlot` and `MAX_MAILBOX_CONCURRENCY = 4` around every request in `callGraphAPI`.
- `src/main/email/folder-utils.ts`: `CHILD_FETCH_CONCURRENCY` 5 to 4.
- `src/main/graph-client/index.test.ts`: five tests; `src/main/protected/index.ts`: comment only.

### Verification

Under `mise exec --`: biome, tsc, knip, rumdl clean; `bun run test:coverage` 1616 tests passed at 100%; `bun run ki:test:smoke` passed with 49 tools. Re-run at HEAD `606b3cb`: `bun run test` 51 files, 1616 tests passed; coverage 100% (4239/4239 statements, 2899/2899 branches); smoke passed with 49 tools.

### Outstanding concerns

- `Retry-After` handling was checked and is correct; none changed. A multi-mailbox server would need to key on the mailbox, not the endpoint.

### Post-change review

The goal holds and scope stayed inside the boundary.

### Mini recap

A shared limit of 4 per mailbox now holds across every Graph caller.

## Done

Accepted 19 December 2026 by Kris, on a question card through Kitteth, after an independent review by Kitteth's reviewer that passed the record against its code and tests.

## Discussion

Raised by Kris through cairn.harbour change 70, section 7.2.
