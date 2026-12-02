# Search folders

A search folder is a saved search that Outlook shows as a folder. It holds no mail of its own: Exchange keeps it filled with the messages in its source folders that match its filter, so a message appears in it without moving. Deleting one removes the saved search and never a message.

Three tools manage them. `m365_email_search_folders_list` is read-only, `m365_email_search_folder_create` needs `MCP_M365_ACCESS_LEVEL=write`, and `m365_email_search_folder_delete` needs `destructive`. All three work within the `Mail.ReadWrite` permission the server already requests, so no new consent is needed.

## Create one

Give the folder a name, a parent, the folders it searches and a filter. The parent and each source are either a well-known name (`inbox`, `drafts`, `sentitems`, `deleteditems`, `junkemail`, `archive`, `outbox`, `msgfolderroot`, `searchfolders`) or a full custom path such as `Projects/2026`, or an id from `m365_email_folders_list` passed as `parentFolderId` or in `sourceFolderIds`. Give the parent one way only.

To search the whole mailbox, use `msgfolderroot`, the top of the mailbox, as the one source and include its nested folders:

```json
{
  "name": "Project/Alpha",
  "parentFolder": "inbox",
  "sourceFolders": ["msgfolderroot"],
  "includeNestedFolders": true,
  "filterQuery": "categories/any(c:c eq 'Project/Alpha')"
}
```

`filterQuery` is a Microsoft Graph filter over messages, such as `categories/any(c:c eq 'Name')` for a category or `isRead eq false` for unread mail. Graph rejects a filter it cannot run, and the error names it.

The tool refuses a name that a folder of any kind already has under the same parent, compared without case, and creates nothing. Exchange fills a new search folder in the background, so it may show few messages for a while.

## List them

With no arguments, `m365_email_search_folders_list` walks the whole mailbox, including Outlook's own Search Folders root, which it shows under `searchfolders`. With `parentFolder` or `parentFolderId` it lists the search folders beneath that folder at any depth. Each entry gives the id, display name, path, parent id, filter, source folder ids and whether nested folders are searched.

## Delete one

`m365_email_search_folder_delete` takes one id and previews by default; pass `dry_run: false` to delete. It reads the folder first and refuses, with `NOT_A_SEARCH_FOLDER`, anything Graph does not report as a search folder, so it can never delete an ordinary mail folder or the mail in it. Use `m365_email_folder_delete` for those.

## The protected list

With `MCP_M365_PROTECTED_FILE` set, creating a search folder beneath a protected folder, or deleting one that sits inside a protected subtree, is refused with `PROTECTED_REFUSED`, previews included. A protected folder may still be a source: searching it changes nothing. See [Protect folders and categories from change](configuration.md#protect-folders-and-categories-from-change).
