---
ki-id: KI-MCP-M365-TOOL-025
ki-area: TOOL
title: Mail search folders
ki-kind: deliver
ki-purpose: capability
ki-priority: high
ki-size: m
ki-assignee: work/ki.tools
ki-status: done
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: 71ac754e40bf857a13e5997b029fe6b0a2b266b9
ki-created-at: 2026-12-02T12:45:00Z
ki-updated-at: 2026-12-03T03:27:00Z
---

# KI-MCP-M365-TOOL-025: Mail search folders

## Goal

The server can create, list and delete Outlook search folders through Microsoft Graph's `mailSearchFolder` resource, so a caller can keep one standing view per project category, and the delete can never remove an ordinary mail folder or its mail.

## Context

Kris decided on 2 December 2026 (D12-SEARCH-FOLDERS a, in the cairn.harbour change document for the D12 HNR mailbox) that Wicket will create one search folder under the HNR Inbox per project category: `HNR/5G-EMERGE`, `HNR/BEACON`, `HNR/Bouygues`, `HNR/Merapar` and `HNR/Sky`. Each searches the whole mailbox with a filter such as `categories/any(c:c eq 'HNR/5G-EMERGE')`. mcp-m365 0.10.0 (71ac754) has no search-folder support: `m365_email_folder_create` posts a plain `displayName` (`src/main/folder/create.ts`), `m365_email_folders_list` selects base `mailFolder` fields only (`src/main/folder/list.ts`), and `m365_email_folder_delete` deletes any folder by path (`src/main/folder/delete.ts`).

Graph creates a search folder with `POST /me/mailFolders/{parentId}/childFolders` and a body carrying `@odata.type: microsoft.graph.mailSearchFolder`, `displayName`, `sourceFolderIds`, `includeNestedFolders` and `filterQuery`; lists it among a folder's `childFolders`, where it carries `@odata.type: #microsoft.graph.mailSearchFolder`; and deletes it like any folder, with `DELETE /me/mailFolders/{id}`. All three sit within the `Mail.ReadWrite` scope the server already requests.

## Boundary

- **In:** three tools in the folder group: create under a parent named as a well-known folder, a full path or an id, from source folders named the same ways, with `msgfolderroot` and nested folders documented as the whole mailbox, refusing a duplicate display name under the same parent; list under a parent or across the mailbox, with id, display name, path, parent, filter, sources and the nested flag; delete one by id, refusing anything that is not a `mailSearchFolder`, previewing by default, and honouring the protected list; tests at 100% coverage, the smoke list, README, user guides and the changelog.
- **Out:** creating Harbour's five folders on the live HNR mailbox, which Wicket does once this is released; updating an existing search folder's filter or sources; a release, version bump or `mcporter` restart; changing `m365_email_folder_delete`.

## Pull

### Approach

Add `src/main/folder/search.ts` with a shared folder-reference resolver (well-known name, then full path, or an explicit id), a create handler that resolves parent and sources, runs the protected-list guard on the parent, refuses an existing child of the same name, and posts the `mailSearchFolder` body; a list handler that walks `childFolders` without `$select` so the derived properties and `@odata.type` come back; and a delete handler that reads the folder, refuses unless its `@odata.type` is `mailSearchFolder`, guards and previews before deleting. Register the three in `src/tools/folder/index.ts`.

### Acceptance

The repository's full gate passes at 100% coverage, the smoke test lists the three new tools, and a test proves the delete refuses an ordinary folder, a folder with no type annotation and a protected search folder without any write.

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

The approved boundary: three tools in the folder group on Graph's `mailSearchFolder`, with tests, smoke list, README, user guides, `AGENTS.md` and changelog. Excluded as planned: creating Harbour's folders on the live mailbox, updating a search folder's filter or sources, any release, version bump or `mcporter` restart, and any change to `m365_email_folder_delete`. Baseline `71ac754e40bf857a13e5997b029fe6b0a2b266b9`; delivered on branch `ferris/search-folders` in commits `7e78923` (feature) and `28dd73c` (neutral example names), unpushed.

- `m365_email_search_folder_create` (`write`): `name`, `parentFolder` or `parentFolderId` (exactly one), `sourceFolders` (well-known names or full paths) and/or `sourceFolderIds` (at least one source in all), `includeNestedFolders` (required boolean), `filterQuery`. The whole mailbox is `sourceFolders: ["msgfolderroot"]` with `includeNestedFolders: true`.
- `m365_email_search_folders_list` (`read`): optional `parentFolder` or `parentFolderId`; none walks the mailbox and Outlook's `searchfolders` root. Returns `structuredContent` with id, display name, path, parent id, filter, source ids, nested flag and `isSupported`.
- `m365_email_search_folder_delete` (`destructive`): `id`, `dry_run` (default true).

### Change Summary

- `src/main/folder/search.ts`: the three handlers, a folder-reference resolver (well-known name first, then full path; ids passed separately), and `searchFolderListResultSchema`. Create posts `{"@odata.type": "microsoft.graph.mailSearchFolder", displayName, includeNestedFolders, sourceFolderIds, filterQuery}` to `me/mailFolders/{parentId}/childFolders`, with source ids resolved and de-duplicated. Before posting it runs the protected-list guard on the parent and reads the parent's children unselected, refusing any child of the same name, compared trimmed and without case, of either kind. Delete reads `me/mailFolders/{id}` unselected and refuses with `NOT_A_SEARCH_FOLDER` unless `@odata.type` is exactly `#microsoft.graph.mailSearchFolder`, so a folder with no annotation is refused too; then it guards, previews, and only with `dry_run: false` sends `DELETE`.
- `src/tools/folder/index.ts`: registrations, alphabetical, with `graphIdSchema` for ids and bounded arrays and strings.
- `src/main/folder/index.ts`: exports. `scripts/smoke.ts`: three names (48 tools).
- `src/main/folder/search.test.ts` (31 tests) and `src/main/protected/guards.test.ts` (create and delete as guarded tools, and the dry-run refusal).
- `README.md`, `docs/guides/user/search-folders.md` (new), `docs/guides/user/_index.md`, `configuration.md` and `troubleshooting.md` (level counts now 19, 39 and 48; troubleshooting's were stale at 14, 36 and 44), `AGENTS.md` invariant 5 and the structured-output list, `CHANGELOG.md` under Unreleased.
- Decisions: duplicates are refused against folders of any kind, since Graph would refuse an ordinary folder of that name anyway; giving both a parent path and a parent id is refused rather than letting the id win as the message tools do; failures go through `errorResult` so the 401 hint holds. No new permission: create and delete use `Mail.ReadWrite` and list uses `Mail.Read`, both already requested.

### Verification

In the worktree at `28dd73c`: `bunx tsc -p tsconfig.json --noEmit` clean; `bunx @biomejs/biome check .` no errors (the one warning and one info are on `main` already); `bun run test:coverage` 1534 tests passed at 100% statements, branches, functions and lines; `bun run ki:test:smoke` passed with 48 tools; `bunx rumdl check` clean; `ki repo audit` adds no finding beyond `main`'s except this record's project-rollout warning, which every open record here carries. `main`'s existing failures (three roadmap titles over four words, dependencies past the adoption window) are unchanged. No live Graph call was made.

### Outstanding concerns

- Graph behaviour is verified against Microsoft's documented shapes only, not a live mailbox: that an unselected `childFolders` listing and a single-folder `GET` return `@odata.type: #microsoft.graph.mailSearchFolder` with the search properties. If a `GET` ever omitted the annotation, delete would refuse every folder, which fails safe.
- The mailbox-wide list recurses only into folders whose `childFolderCount` is above zero. If Exchange did not count search folders there, a folder whose only children are search folders would be skipped in the mailbox-wide list; a listing under a named parent always reads its direct children, so Wicket's `parentFolder: "inbox"` case is unaffected.
- Display names containing `/`, such as Harbour's category-named folders, are legal in Outlook, but the path-based folder tools split on `/`, so such a folder is addressable by id only and its listed path is ambiguous to read.
- `ki-project` is absent, as on every other record here.

### Post-change review

The goal holds: create, list and delete cover Harbour's five folders, and the delete cannot remove an ordinary folder or its mail, by type check before any guard or write, proved by tests for an unannotated folder, another folder type, an unprefixed type string and an empty answer. Scope stayed inside the boundary. Regression risk is low: existing handlers are untouched apart from exports, and the guard-test mock gained `callGraphAPIPaginated`. Ready for acceptance once Kris has read the concerns; a first live use by Wicket after release is the real check of the Graph shapes.

### Mini recap

Three search-folder tools landed on `ferris/search-folders` with full tests, docs and the smoke list, at 100% coverage and a clean gate, with no new permission and no live calls. Concerns are the unverified live Graph shapes, the `childFolderCount` assumption for mailbox-wide listing, and `/` in folder names. Learning route to propose: the `/`-in-names limit of path-based folder references could become its own record if Harbour hits it.

## Done

Accepted by Kris on 3 December 2026, at 03:22 UTC, through Loreward (ACCEPT-DELIVERED a), against the Review above. It has been live in hnr-mcp-m365 since the mcporter daemon restarted on 3 December, and Wicket's live test passed.

## Discussion

### Origin

Requested by Wicket (cairn.harbour) through Ferris on 2 December 2026, following D12-SEARCH-FOLDERS a. **Rollout:** once released and the hnr-mcp-m365 instance restarted, cairn.harbour is told along the tree so Wicket can create the five folders.
