---
ki-id: KI-MCP-M365-TOOL-025
ki-area: TOOL
title: Mail search folders
ki-kind: deliver
ki-purpose: capability
ki-priority: high
ki-size: m
ki-assignee: work/ki.tools
ki-horizon: now
ki-status: in-progress
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: 71ac754e40bf857a13e5997b029fe6b0a2b266b9
ki-created-at: 2026-12-02T12:45:00Z
ki-updated-at: 2026-12-02T12:45:00Z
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

## Discussion

### Origin

Requested by Wicket (cairn.harbour) through Ferris on 2 December 2026, following D12-SEARCH-FOLDERS a. **Rollout:** once released and the hnr-mcp-m365 instance restarted, cairn.harbour is told along the tree so Wicket can create the five folders.
