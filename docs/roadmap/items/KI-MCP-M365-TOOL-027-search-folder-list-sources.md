---
ki-id: KI-MCP-M365-TOOL-027
ki-area: TOOL
title: Search folder list sources
ki-project: m365-routing
ki-priority: medium
ki-size: s
ki-assignee: work/ki.tools
ki-status: cancelled
ki-resolution: rejected
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: null
ki-created-at: 2026-12-03T00:42:00Z
ki-updated-at: 2026-12-27T20:00:08Z
---

# KI-MCP-M365-TOOL-027: Search folder list sources

## Goal

`m365_email_search_folders_list` reports each search folder's real source folders and whether nested folders are included, so a caller can check what a folder searches without opening it.

## Context

Wicket (cairn.harbour) ran the first live test on 3 December 2026, after the search-folder tools (KI-MCP-M365-TOOL-025) went live. It created five search folders under the HNR Inbox with `sourceFolders: ["msgfolderroot"]` and `includeNestedFolders: true`; `5G-EMERGE` already returned 205 messages, so the folders search the whole mailbox. Yet the list reported `sourceFolderIds: []` and `includeNestedFolders: false` for all five.

The list collects folders through `childFolders` endpoints read unselected (`src/main/folder/search.ts`), and maps a missing `sourceFolderIds` to `[]` and a missing `includeNestedFolders` to `false`. Graph appears not to return the `mailSearchFolder` properties on a collection read, though a single-folder read does (the folder read in the same file comes back with them). The likely fix is to read each search folder by id, or select the derived properties explicitly, and to report a property Graph did not return as unknown rather than as empty or false.

## Boundary

- **In:** the list's source and nested-folder values, read so Graph returns them, with a value Graph omits shown as unknown; tests at 100% coverage; the changelog.
- **Out:** create and delete, which behave correctly live; a release or `mcporter` restart.

## Cancelled

Cancelled on 27 December 2026 with Kris's agreement, in the Knowledge Islands roadmap cut: it is a minor misreport, and the search folders themselves work. It leaves no outstanding change.

## Discussion

Reported by Wicket from its live test. Whether to read each search folder by id or select the derived properties on the collection is for planning, once a live read shows which Graph honours. Captured as triage for Kris to adopt or cancel.
