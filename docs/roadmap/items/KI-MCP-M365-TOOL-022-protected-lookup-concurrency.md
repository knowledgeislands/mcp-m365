---
ki-id: KI-MCP-M365-TOOL-022
ki-area: TOOL
title: Protected lookup concurrency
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

# KI-MCP-M365-TOOL-022: Protected lookup concurrency

## Goal

The protected-list check before a write stays within Microsoft Graph's limit of 4 concurrent requests per mailbox, and a throttled Graph call waits out `Retry-After` rather than failing the write.

## Context

Wicket (cairn.harbour) moved 994 HNR messages on 28 November 2026, and Microsoft throttled the large batches; batches of four worked around it. In mcp-m365 0.10.0 (045a030), `findHits` in `src/main/protected/index.ts` reads each target message's folder and categories with `LOOKUP_CONCURRENCY = 5` (line 276) parallel `GET me/messages/{id}` calls through `mapLimit`, one more than Graph's 4 per mailbox. The guard runs before any message moves (`guardWrite` in `src/main/folder/move.ts`), and the move itself is sequential, so the lookups are where the concurrency comes from. `mapLimit` rests on `Promise.all`, so one throttled lookup rejects the whole guard. The Graph client in `src/main/graph-client/index.ts` has no 429 or `Retry-After` handling: anything other than a 2xx or a 401 rejects as `API call failed with status …`.

## Boundary

- **In:** lowering `LOOKUP_CONCURRENCY` to 4, or making it configurable with 4 as the default; honouring `Retry-After` on a 429 (and 503) in the Graph client, with a bounded number of retries, so the lookups and the writes behind them both benefit.
- **Out:** changing the guard's all-or-nothing semantics; batching through Graph's `$batch` endpoint, which is a separate design.

## Pull

### Approach

Fix `LOOKUP_CONCURRENCY` at 4 in `src/main/protected/index.ts`. In `callGraphAPI` (`src/main/graph-client/index.ts`), split the single request into `requestOnce` and wrap it in a bounded retry loop: a 429 or 503 rejects with an internal throttle error carrying `Retry-After`, which the loop waits out and retries; anything else rejects as before. Pagination goes through `callGraphAPI`, so it benefits too.

### Acceptance

The full gate passes at 100% coverage; tests prove at most four lookups run at once, that `Retry-After` in seconds and as an HTTP date is waited out, that a write body is sent again on retry, and that the retries are bounded.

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

The approved boundary, on `main` (baseline `46a613c`) in commit `68c5b7c`, landed from branch `ferris/harbour-fixes` after rebasing onto `main`, with the release in `818b98c`, released as [v0.11.0](https://github.com/knowledgeislands/mcp-m365/releases/tag/v0.11.0). Excluded as planned: the guard's all-or-nothing semantics are unchanged, and there is no `$batch`.

### Change Summary

- `src/main/protected/index.ts`: `LOOKUP_CONCURRENCY` is 4, exported, and documented as Graph's per-mailbox limit.
- `src/main/graph-client/index.ts`: `callGraphAPI` retries a 429 or 503 up to `MAX_THROTTLE_RETRIES` (3) times. It waits out `Retry-After`, read by `parseRetryAfter` as delta-seconds or an HTTP date, up to `MAX_RETRY_AFTER_MS` (30 seconds); with no header it backs off 1, 2 and 4 seconds. A longer `Retry-After`, or a fourth throttle, rejects at once with the same `API call failed with status …` error as before, redacted where the call asked for redaction. Other statuses, 401 and network errors are not retried.
- Tests in `src/main/graph-client/index.test.ts` (11 new) and `src/main/protected/index.test.ts` (peak concurrency of 4 over ten lookups). `docs/guides/user/troubleshooting.md` explains a 429 or 503 that survives the retries.
- Choices: a fixed 4 rather than a setting, since Graph's limit is fixed and a larger value is always wrong; a 30-second cap per wait, so three waits stay near the client's call timeout, and failing at once on a longer `Retry-After` rather than retrying early into a certain second 429; retrying writes too, since a 429 or 503 means Graph did not do the work. `callGraphAPIDownload` is not retried: it returns a pre-authenticated URL and is outside the guard and the move path.

### Verification

In the worktree at the branch head, under `mise exec --`: `bunx biome check .` no errors (the one warning and one info, a schema-version note and a non-null assertion in `availability.test.ts`, are on `main` already); `bunx tsc -p tsconfig.json --noEmit` clean; `bunx knip` clean apart from `main`'s configuration hints; `bunx syncpack format --check` and `syncpack lint` clean; `bunx rumdl check .` clean; `bun run test:coverage` 1607 tests passed at 100% statements, branches, functions and lines; `bun run ki:test:smoke` built and passed with 49 tools. The installed `ki` CLI was not run, so `ki repo audit` is for the lander. No live Graph call was made.

### Outstanding concerns

- A 503 from Graph is taken to mean the request was not processed, as Microsoft documents for throttling; if a gateway ever returned 503 after a move had gone through, the retry would find the message gone and fail, not duplicate, because a move is by id.
- Worst-case added latency is three 30-second waits; the routing passes are batch-bounded, so a caller with a short timeout should keep `maxActions` small while throttled.

### Post-change review

The goal holds: the guard reads at most four messages at once, and a throttled lookup or write waits and retries instead of failing the call. Scope stayed inside the boundary. Regression risk is low: only 429 and 503 change behaviour, and their final error text is unchanged.

### Mini recap

Lookups now stay within Graph's four-per-mailbox limit, and every Graph call rides out short throttling with bounded retries. Ready for acceptance; Wicket's next large D12 move pass is the live check.

## Done

Accepted 3 December 2026 by Kris on the review packet above.

## Discussion

Proposed by Wicket. Whether a configurable value earns its keep over a fixed 4 is for planning. Captured as triage for Kris to adopt or cancel.

### Acceptance

SIGNOFF-QUICK a, sign-off bundle 1, Kris's voice room, 09:24 GMT.
