---
ki-id: KI-MCP-M365-TOOL-027
ki-area: TOOL
title: Search folder list shows its sources
ki-kind: deliver
ki-purpose: correctness
ki-priority: medium
ki-size: xs
ki-assignee: work/ki.tools
ki-horizon: next
ki-status: triage
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: 488e709a3d5009b4292df464725e18963856e5ca
ki-created-at: 2026-12-03T00:42:00Z
ki-updated-at: 2026-12-03T00:42:00Z
---

# KI-MCP-M365-TOOL-027: Search folder list shows its sources

## Goal

`m365_email_search_folders_list` reports each search folder's real source folders and whether nested folders are included, so a caller can check what a folder searches without opening it.

## Context

Wicket (cairn.harbour) ran the first live test on 3 December 2026, after the search-folder tools (KI-MCP-M365-TOOL-025) went live. It created five search folders under the HNR Inbox with `sourceFolders: ["msgfolderroot"]` and `includeNestedFolders: true`; `5G-EMERGE` already returned 205 messages, so the folders search the whole mailbox. Yet the list reported `sourceFolderIds: []` and `includeNestedFolders: false` for all five.

The list collects folders through `childFolders` endpoints read unselected (`src/main/folder/search.ts`), and maps a missing `sourceFolderIds` to `[]` and a missing `includeNestedFolders` to `false`. Graph appears not to return the `mailSearchFolder` properties on a collection read, though a single-folder read does (the folder read in the same file comes back with them). The likely fix is to read each search folder by id, or select the derived properties explicitly, and to report a property Graph did not return as unknown rather than as empty or false.

## Boundary

- **In:** the list's source and nested-folder values, read so Graph returns them, with a value Graph omits shown as unknown; tests at 100% coverage; the changelog.
- **Out:** create and delete, which behave correctly live; a release or `mcporter` restart.
