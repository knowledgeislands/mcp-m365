---
ki-id: KI-MCP-M365-TOOL-024
ki-area: TOOL
title: Aged pass, any folder
ki-kind: deliver
ki-project: m365-routing
ki-priority: medium
ki-size: m
ki-assignee: work/ki.tools
ki-status: done
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: be681d4e8f298991122bc9f662bd9305e3569416
ki-created-at: 2026-11-28T02:04:00Z
ki-updated-at: 2026-12-03T09:27:52Z
---

# KI-MCP-M365-TOOL-024: Aged pass, any folder

## Goal

An `aged` rule can name any source folder, not only a `_TRIAGE` subfolder, and can test how long mail has sat read rather than how long ago it arrived, so concluded topic mail can be moved on from a D12 folder without ever touching unread or flagged mail, deleting anything or dropping a category.

## Context

Wicket (cairn.harbour) asked on 28 November 2026 for this capture. HNR's Route Triage now files into D12 folders, and Kris agreed D12 for the HNR mailbox the same day. Plan line H40 in ki-cairn-harbour `d12/rules-hnr.toml` cannot be expressed: concluded topic mail in `D12/04 Decide` (any `HNR/` category, read and unflagged for 14 days) moves to `D12/10 Deposit`, keeping its category. In mcp-m365 0.10.0 (cd138ec) three things stand in the way:

1. **Folder scope.** `handleAgedRun` in `src/main/triage/run.ts` (lines 627–646) walks only `childPaths(map, TRIAGE_ROOT)` (line 633), the immediate children of `_TRIAGE` (`childPaths`, `src/main/triage/graph-ops.ts` lines 67–73; `TRIAGE_ROOT`, `src/main/triage/folders.ts` line 12). `referencedFolders` (`run.ts` lines 604–616) narrows that walk by comparing `folder:` values with the leaf name, and the matcher's `folder:` arm (`src/main/triage/matcher.ts` line 153) compares `record.folder`, which `toEmailRecord` sets to that leaf (`src/main/triage/message.ts` lines 46–74). The tool description (`src/tools/triage/index.ts` line 80) and the user guide (`docs/guides/user/email-routing.md` line 55) say the same. A rule naming `D12/04 Decide` therefore matches nothing.
2. **Age basis.** `age:` counts from arrival: the matcher subtracts `record.received`, Graph's `receivedDateTime` (`matcher.ts` lines 145–150; `message.ts` line 54), from `now`, and `listFolderMessages` reads each folder oldest-received first (`graph-ops.ts` lines 76–96). `TRIAGE_SELECT_FIELDS` (`message.ts` line 12) has no `lastModifiedDateTime`. Graph exposes no read time, so the nearest proxy is `lastModifiedDateTime` with `isRead: true`. That proxy is wrong whenever anything else changes the message: a category added or removed, a flag set or cleared, a move, an `untag:` by this engine, or an Outlook client touch all reset it, so a reading can only be "unchanged for N days while read", never "read N days ago".
3. **Category prefix.** `category:` matches one exact name, compared without case (`matcher.ts` lines 139–142), so "any `HNR/` category" needs every category listed as its own rule, or a prefix form.

It also carries ACTION-DONE, from tools-ki, merged in on Kris's word on 3 December 2026 (TOOLS-MERGE-179 a, REGROUP-BATCH, through Loreward). Kris asked on 5 November 2026, under EMAIL-ENGINE a, for the mail-engine half of 981-AGE to be held with the engine's owner; personal.reg.assistant-terra relayed it as ATER-031 (21:22 GMT) in Principal `+/_WORK/ki.sop.main/messages.md`: "`mcp-m365` measuring age from last touch, and ACTION-DONE, with the per-folder archive rules that follow them." It came from krisb/assistant's Microsoft 365 mail capture record, formerly PERSONAL-ASSISTANT-M365-004 and HNR-PRINCIPAL-KM-067. ACTION-DONE is Route Triage's ACTION-DONE a: finished action mail, read and concluded, filed on rather than left in place. It was adopted with the uniform 14-day archive but never went live, because both moved mail into the frozen `_ARCHIVE`; its D12 counterpart is rule H40, so the aged pass this record widens is where it lands. The per-folder archive rules that follow, one for each triage folder, written with Kris, wait on this record; Kris's goal for them is that "whether the mail system itself records when an email was read is looked into and used, without building a record of our own."

The hard limits are expressible today as conditions (`!status:unread status:unflagged`, `move:` only) but are the rule author's to keep, since the aged block also supports `delete` and `mark:` (`src/main/triage/types.ts` line 72). A Graph move keeps a message's categories, and the aged pass's `move:` adds or removes none.

## Boundary

- **In:** `folder:` and the aged walk accepting a full folder path outside `_TRIAGE` (for example `folder:"D12/04 Decide"`), read with its own window as each `_TRIAGE` folder is now; an age-since-read test, or a clearly named `lastModifiedDateTime` proxy such as `idle:14d`, documented with what resets it; a way to match a category prefix, if planning keeps it in scope; for a source outside `_TRIAGE`, an engine guard that never acts on unread or flagged mail, allows only `move:` (no `delete`), and keeps categories, whatever the rule says; tool description, user guide, lint and fixtures updated.
- **In, ACTION-DONE:** finished action mail, read, unflagged and concluded, moved on by the same aged pass under the same engine guard, so that Route Triage's ACTION-DONE and its D12 counterpart H40 can be expressed as rules; the age it uses is the same age-since-read test or named proxy.
- **Out:** Harbour's D12 rule file and plan line H40 themselves; the per-folder archive rules, which are HNR routing notes and rule lines written with Kris; any read-time tracking of the engine's own (a read-state history in the tracking cache is a separate design); changing the inbound pass's Inbox scope.

## Pull

### Approach

Keep the engine's shape and widen three points. `folder:` resolves like a `move:` target with a `/` (a full path) and otherwise as a `_TRIAGE` subfolder, both in the matcher and in the aged walk, which reads each named folder in its own window and sets the record's folder to its full path. A new `idle:Nd` predicate reads `lastModifiedDateTime`. `category:` takes a trailing `*` as a prefix. The engine guard, `outsideTriageRefusal` in `folders.ts`, runs per message in `runPass` before any action for mail read outside `_TRIAGE`, and Graph is asked for read, unflagged mail only so such mail cannot fill the window. The lint gains `outside-triage-action` (blocking), prefix-aware category checks and shadowing.

### Acceptance

The full gate passes at 100% coverage; tests prove a full-path source is read and its concluded mail moved with categories kept, that unread, flagged and non-move cases are refused with no write, that `idle:` reads the last change, and that existing `_TRIAGE` rules route as before.

### Dependencies

None. KI-MCP-M365-TOOL-022's throttling fix lands in the same release.

### Open questions

None blocks the first step.

### Repositories

mcp-m365.

### Package

`work/ki.tools`, held by Ferris.

## Review

### Delivered

The approved boundary, ACTION-DONE included, on `main` (baseline `46a613c`) in commit `e96d0cc`, landed from branch `ferris/harbour-fixes`, with the release in `818b98c`, released as [v0.11.0](https://github.com/knowledgeislands/mcp-m365/releases/tag/v0.11.0). Excluded as planned: Harbour's D12 rule file and H40, the per-folder archive rules, any read-time record of the engine's own, and the inbound pass's Inbox scope.

H40 and ACTION-DONE can now be written as one aged rule each, for example:

```text
folder:"D12/04 Decide" category:"HNR/*" idle:14d !status:unread status:unflagged -> move:D12/10 Deposit
```

### Change Summary

- `src/main/triage/folders.ts`: `resolveFolderTerm`, `isTriagePath`, `actionsRefusedOutsideTriage` and `outsideTriageRefusal`, the engine guard.
- `matcher.ts`: `folder:` compares full paths, so a fixture's bare leaf still matches; `idle:` arm; `category:` prefix.
- `types.ts`, `parser.ts`, `message.ts`: `idle` predicate (broad, validated as `Nd`), `EmailRecord.modified`, `lastModifiedDateTime` in `TRIAGE_SELECT_FIELDS`.
- `graph-ops.ts`: `listFolderMessages` takes `readUnflaggedOnly`, sending `READ_UNFLAGGED_FILTER`.
- `run.ts`: the aged walk reads the named `_TRIAGE` subfolders and any named full path outside it, each in its own window, filtered outside `_TRIAGE`; `runPass` refuses guarded messages before any action and reports them in a new optional `guarded` list (subject, sender, received, folder, rule line, reason); `outside-triage-action` blocks a run.
- `lint.ts`: `outside-triage-action` (error); a `category:` prefix is declared when it covers a declared name; `category:X/Y` shadows under `category:"X/*"`.
- Tool descriptions, README, `AGENTS.md`, the user guide (a new section on folders outside `_TRIAGE` and `idle:`, and the prefix form), the synthetic fixture and `semantics.test.ts`, plus tests in `run.test.ts`, `matcher.test.ts`, `lint.test.ts`, `message.test.ts`, `graph-ops.test.ts` and `parser.test.ts`.
- Choices, each the simplest sound option:
  - **Age proxy.** `idle:Nd` on `lastModifiedDateTime`, named for what it measures. Graph exposes no read time: `lastModifiedDateTime` is the only per-message change time, and a read-state history in the tracking cache is out of scope here. The guide lists what resets it, and pairing it with `!status:unread` gives "unchanged for N days while read".
  - **Full path.** A `folder:` value with a `/` is a full path, matching how `move:` targets and `lookups.ts` already read one; a bare quoted name stays a `_TRIAGE` subfolder, since every existing aged rule quotes its folder for the space. `thread:filed` mapping is unchanged and stays right.
  - **Category prefix.** In scope, as a trailing `*` on `category:` only; `tag:` and `untag:` still take whole names.
  - **Guard.** Unread, no read state, and flagged mail are refused; complete mail may move. Only `move:` runs (`suggest` and `hold` have no effect and pass), so categories stay. It applies to any message read from outside `_TRIAGE`, whatever rule matched it; the Graph filter only keeps such mail out of the window.

### Verification

In the worktree at the branch head, under `mise exec --`: `bunx biome check .` no errors (the one warning and one info, a schema-version note and a non-null assertion in `availability.test.ts`, are on `main` already); `bunx tsc -p tsconfig.json --noEmit` clean; `bunx knip` clean apart from `main`'s configuration hints; `bunx syncpack format --check` and `syncpack lint` clean; `bunx rumdl check .` clean; `bun run test:coverage` 1607 tests passed at 100% statements, branches, functions and lines; `bun run ki:test:smoke` built and passed with 49 tools. The installed `ki` CLI was not run, so `ki repo audit` is for the lander. No live Graph call was made.

After the release, Wicket's H40 report-mode run at about 08:56 UTC on 3 December 2026 confirmed that Graph accepts the filter on `D12/04 Decide` and `D12/04 Decide/5G-EMERGE`, returning messages for both with no error and moving nothing, as recorded in Harbour's `d12/h40-report-hnr-2026-12-03.md`.

### Outstanding concerns

- The Graph filter `isRead eq true and flag/flagStatus ne 'flagged'`, led by the `receivedDateTime` bound for `$orderby`, follows Microsoft's documented filter forms, and was not run against a live mailbox before the release; Wicket's H40 run, under Verification, has since confirmed it live. If Graph refused it, the aged pass would fail for that folder with an error and move nothing, which fails safe; the per-message guard does not depend on it.
- `lastModifiedDateTime` can be reset by Outlook clients for reasons a user would not call a change, so `idle:` can only ever wait too long, never act too early.
- A folder outside `_TRIAGE` at the mailbox's top level, with no `/` in its path, cannot be named, since a bare name means a `_TRIAGE` subfolder. D12's folders are nested, so H40 is unaffected.
- A folder whose own display name contains `/` cannot be named either, as with every path-based tool here.

### Post-change review

The goal holds: an aged rule can name `D12/04 Decide`, test how long mail has sat unchanged, and match any `HNR/` category, and the engine never touches unread or flagged mail, deletes, or drops a category outside `_TRIAGE`, whatever the rule says, proved by tests that make no write. Scope stayed inside the boundary. Regression risk is low: a rule without a `/` in `folder:` routes exactly as before, `idle:` and prefixes are new terms, and the semantics fixture's existing expectations are unchanged.

### Mini recap

The aged pass now reaches any folder by full path, with `idle:` and category prefixes, behind an engine guard that only moves read, unflagged mail. Ready for acceptance; Wicket's first report-mode run of H40 after release confirmed the Graph filter live. Learning route to propose: if Harbour wants a true read time, a first-seen-read record in the tracking cache is its own record.

## Done

Accepted 3 December 2026 by Kris on the review packet above.

## Discussion

Whether the proxy is honest enough to ship, or whether the engine should record a first-seen-read time in its tracking cache instead, is for planning. `lookups.ts` (`src/main/triage/lookups.ts` lines 16–19 and 83–98) assumes an aged `folder:X` stands for `_TRIAGE/X` when it maps archives to their feeding folders for `thread:filed`, so a full-path `folder:` must keep that mapping right. Overlap: KI-MCP-M365-TOOL-023 adds `flag` to the general read and list tools, while the aged engine already reads flag state, so this record does not depend on it; KI-MCP-M365-TOOL-022's protected-list lookups and missing `Retry-After` handling also bound a D12 move pass, which moves in the same batches; KI-MCP-M365-TOOL-021 (`conversationId` on list, read and search) does not touch the aged engine. Blocks Harbour plan line H40. **Rollout:** once it lands, cairn.harbour is told along the tree. Captured as triage for Kris to adopt or cancel.

### Acceptance

SIGNOFF-M365-024 a, Kris's voice room, 09:25 GMT.

Kris will check how the rules behave in his own mailbox later and report anything unexpected; this is his own follow-up, not a condition of acceptance.
