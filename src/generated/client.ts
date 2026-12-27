// @ts-nocheck
// Generated on 2026-12-27T18:51:51.025Z by @knowledgeislands/mcp-m365@0.15.0
// Server: hnr-mcp-m365
// Source: /Users/krisbrown/.mcporter/mcporter.json
// Transport: STDIO /Users/krisbrown/.local/share/mise/shims/node /Users/krisbrown/kis/ki/mcp-m365/dist/mcp-server/index.js

import { type CallResult, createRuntime, createServerProxy } from 'mcporter';

type RuntimeInstance = Awaited<ReturnType<typeof createRuntime>>;

export interface HnrMcpM365Tools {
  /**
   * Returns information about this MCP M365 server
   */
  m365_about(params?: Record<string, never>): Promise<CallResult>;

  /**
   * Authenticate with Microsoft Graph API to access Outlook data. Initiates the OAuth flow and persists
   * tokens to disk on success — registered under the `write` role because of that token-store mutation.
   *
   * @param force? Force re-authentication even if already authenticated
   */
  m365_auth_start(params?: { force?: boolean }): Promise<CallResult>;

  /**
   * Check the current authentication status with Microsoft Graph API. Returns presence + scope/expiry
   * metadata only — never the token values.
   */
  m365_auth_status(params?: Record<string, never>): Promise<CallResult>;

  /**
   * Read free/busy availability for up to 20 SMTP targets over at most seven days in UTC. Work/school
   * accounts only; returns availability codes or explicit errors, never event details. No calendar
   * mutation.
   */
  m365_calendar_availability_get(params: { schedules: string[]; startDateTime: string /* ISO 8601 */; endDateTime: string /* ISO 8601 */; availabilityViewInterval?: number }): Promise<CallResult>;

  /**
   * Creates a personal calendar event with no attendees. Never sends an invitation: the server is
   * draft-only, so attendees are not accepted.
   *
   * @param subject The subject of the event
   * @param start The start time of the event in ISO 8601 format
   * @param end The end time of the event in ISO 8601 format
   * @param body? Optional body content for the event
   */
  m365_calendar_event_create(params: { subject: string; start: string; end: string; body?: string }): Promise<CallResult>;

  /**
   * Deletes a personal calendar event. Refused for a meeting (any event with attendees, or one you did
   * not organise), because deleting a meeting notifies its attendees or organiser. `dry_run` defaults to
   * true — pass false to actually delete; dry-run fetches the event metadata and returns what would
   * happen.
   *
   * @param eventId The ID of the event to delete
   * @param dry_run? Preview only; do not delete. Default true — pass false to actually delete.
   */
  m365_calendar_event_delete(params: { eventId: string; dry_run?: boolean }): Promise<CallResult>;

  /**
   * Lists upcoming events from your calendar
   *
   * @param count? Number of events to retrieve (default: 10, max: 50)
   * @param startDateTime? ISO 8601 start date/time for the query range (default: now)
   * @param endDateTime? ISO 8601 end date/time for the query range (default: startDateTime + 30 days)
   */
  m365_calendar_events_list(params?: { count?: number; startDateTime?: string; endDateTime?: string }): Promise<CallResult>;

  /**
   * Download one explicitly requested file attachment up to 256 KiB as base64. Bytes are untrusted data;
   * item and reference attachments are unsupported.
   *
   * @param id Message ID
   * @param attachmentId Attachment ID
   */
  m365_email_attachment_get(params: { id: string; attachmentId: string }): Promise<CallResult>;

  /**
   * List one message’s attachment metadata only, without file bytes. Follow the returned
   * Graph-host-pinned nextLink for another page.
   *
   * @param id Message ID
   * @param count? Page size, default 50
   * @param nextLink? Opaque continuation returned by this tool for the same message
   */
  m365_email_attachments_list(params: { id: string; count?: number; nextLink?: string /* Uri */ }): Promise<CallResult>;

  /**
   * Lists the mailbox master category list: names and colours. Needs the MailboxSettings.Read scope.
   */
  m365_email_categories_list(params?: Record<string, never>): Promise<CallResult>;

  /**
   * Adds a category to the mailbox master category list. Needs the MailboxSettings.ReadWrite scope.
   * Refused for a protected category name.
   *
   * @param displayName Category name
   * @param color? Preset colour, default none
   */
  m365_email_category_create(params: { displayName: string; color?: "none" | "preset0" | "preset1" | "preset2" | "preset3" | "preset4" | "preset5" | "preset6" | "preset7" | "preset8" | "preset9" | "preset10" | "preset11" | "preset12" | "preset13" | "preset14" | "preset15" | "preset16" | "preset17" | "preset18" | "preset19" | "preset20" | "preset21" | "preset22" | "preset23" | "preset24" }): Promise<CallResult>;

  /**
   * Changes the colour of an existing master category, named by displayName or id; the name cannot
   * change. Needs the MailboxSettings.ReadWrite scope. Refused for a protected or unknown category, and
   * never creates one.
   *
   * @param displayName? Category name, matched exactly or else without case; give this or id
   * @param id? Category id from m365_email_categories_list; give this or displayName
   * @param color New preset colour: none, or preset0 to preset24
   */
  m365_email_category_update(params: { displayName?: string; id?: string; color: "none" | "preset0" | "preset1" | "preset2" | "preset3" | "preset4" | "preset5" | "preset6" | "preset7" | "preset8" | "preset9" | "preset10" | "preset11" | "preset12" | "preset13" | "preset14" | "preset15" | "preset16" | "preset17" | "preset18" | "preset19" | "preset20" | "preset21" | "preset22" | "preset23" | "preset24" }): Promise<CallResult>;

  /**
   * Creates and saves an email draft in Outlook
   *
   * @param to? Comma-separated list of recipient email addresses
   * @param cc? Comma-separated list of CC recipient email addresses
   * @param bcc? Comma-separated list of BCC recipient email addresses
   * @param subject? Draft email subject
   * @param body? Draft email body content (can be plain text or HTML)
   * @param attachments? Up to 10 base64 file attachments; 2 MiB decoded aggregate and request-size
   *                     limits apply
   * @param importance? Email importance (normal, high, low)
   */
  m365_email_draft_create(params?: { to?: string; cc?: string; bcc?: string; subject?: string; body?: string }): Promise<CallResult>;
  // optional (2): attachments, importance

  /**
   * Preview or create a forward draft with Graph-preserved original content. Never sends. Requires 1 to
   * 50 recipient addresses; pass dry_run: false to create.
   *
   * @param id ID of the original email
   * @param comment? Optional comment added to the Graph-prepared draft
   * @param dry_run? Preview only by default; pass false to create the draft
   */
  m365_email_draft_forward(params: { id: string; comment?: string; dry_run?: boolean; recipients: string[] }): Promise<CallResult>;

  /**
   * Preview or create a threaded reply draft with Graph-preserved quoted content. Never sends; pass
   * dry_run: false to create.
   *
   * @param id ID of the original email
   * @param comment? Optional comment added to the Graph-prepared draft
   * @param dry_run? Preview only by default; pass false to create the draft
   */
  m365_email_draft_reply(params: { id: string; comment?: string; dry_run?: boolean }): Promise<CallResult>;

  /**
   * Preview or create a threaded reply-all draft with Graph-selected recipients and preserved quoted
   * content. Never sends; pass dry_run: false to create.
   *
   * @param id ID of the original email
   * @param comment? Optional comment added to the Graph-prepared draft
   * @param dry_run? Preview only by default; pass false to create the draft
   */
  m365_email_draft_reply_all(params: { id: string; comment?: string; dry_run?: boolean }): Promise<CallResult>;

  /**
   * Deletes an email by moving it to Deleted Items (trash). Use permanent=true to hard delete. `dry_run`
   * defaults to true — pass false to actually delete; dry-run fetches the message metadata and returns
   * subject/sender/date.
   *
   * @param id ID of the email to delete
   * @param permanent? If true, permanently delete the email instead of moving to Deleted Items. Default:
   *                   false
   * @param dry_run? Preview only; do not delete. Default true — pass false to actually delete.
   */
  m365_email_message_delete(params: { id: string; permanent?: boolean; dry_run?: boolean }): Promise<CallResult>;

  /**
   * Reads the content of a specific email. HTML emails are securely sanitized to extract only visible
   * text, preventing prompt injection attacks via hidden content. Shows the follow-up flag status
   * (flagged, complete or notFlagged) and its due and completed times where set.
   *
   * @param id ID of the email to read
   * @param includeRawHtml? Include raw HTML content (UNSAFE - for debugging only, may contain hidden
   *                        prompt injection content)
   */
  m365_email_message_get(params: { id: string; includeRawHtml?: boolean }): Promise<CallResult>;

  /**
   * Marks an email as read or unread
   *
   * @param id ID of the email to mark as read/unread
   * @param isRead? Whether to mark as read (true) or unread (false). Default: true
   */
  m365_email_message_mark_read(params: { id: string; isRead?: boolean }): Promise<CallResult>;

  /**
   * Sets Outlook categories on messages: either `set` the whole list, or `add` and `remove` names
   * (compared case-insensitively). All or nothing against the protected list.
   *
   * @param messageIds IDs of the messages to categorise
   * @param set? Replace the categories with these
   * @param add? Categories to add
   * @param remove? Categories to remove
   */
  m365_email_messages_categorise(params: { messageIds: string[]; set?: string[]; add?: string[]; remove?: string[] }): Promise<CallResult>;

  /**
   * Reads mail changes in one folder since a checkpoint, headers only (no body or preview), each change
   * carrying its follow-up flag (flagStatus, with dueDateTime and completedDateTime where set). Call
   * without deltaLink to start; pass back nextLink to page, and save deltaLink as the checkpoint for the
   * next call.
   *
   * @param folder? Folder name or path (default inbox); ignored with deltaLink
   * @param deltaLink? A nextLink or deltaLink returned by this tool
   */
  m365_email_messages_delta(params?: { folder?: string; deltaLink?: string /* Uri */ }): Promise<CallResult>;

  /**
   * Lists recent emails from your inbox. Each item carries its categories and Graph's follow-up flag,
   * whose flagStatus is flagged, complete or notFlagged, with dueDateTime and completedDateTime where
   * set. With headersOnly, no body preview is read or returned.
   *
   * @param folder? Email folder to list. Use well-known names like 'inbox' or a full custom path like
   *                'Top/Sub' (default: 'inbox')
   * @param folderId? Optional explicit Graph folder ID. If provided, this is used instead of folder path
   *                  resolution.
   * @param count? Number of emails to retrieve (default: 10, max: 1000)
   * @param includeCount? Include total matching count from Microsoft Graph (@odata.count). Default:
   *                      false
   * @param headersOnly? Return headers only: Graph is asked for no body preview or body, and none is
   *                     returned. For privileged or legal mail. Default: false
   */
  m365_email_messages_list(params?: { folder?: string; folderId?: string; count?: number; includeCount?: boolean; headersOnly?: boolean }): Promise<CallResult>;

  /**
   * Search for emails. Every term given is applied together as one Microsoft Graph search; a term is
   * never dropped or relaxed, and a query Graph rejects is returned as an error rather than as other
   * mail. With only flags and dates, a Graph filter is used instead. Each item carries its categories
   * and Graph's follow-up flag, whose flagStatus is flagged, complete or notFlagged, with dueDateTime
   * and completedDateTime where set. With headersOnly, no body preview is read or returned.
   *
   * @param query? Free text or KQL (for example `invoice OR receipt`), applied as written alongside the
   *               other terms
   * @param folder? Email folder to search in. Use well-known names like 'inbox' or a full custom path
   *                like 'Top/Sub' (default: 'inbox')
   * @param folderId? Optional explicit Graph folder ID. If provided, this is used instead of folder path
   *                  resolution.
   * @param from? Sender address or name (matched as a phrase)
   * @param to? Address or name in the To field (matched as a phrase)
   * @param subject? Words in the subject (matched as a phrase)
   * @param hasAttachments? Filter to only emails with attachments
   * @param unreadOnly? Filter to only unread emails
   * @param receivedAfter? Filter to emails received on or after this ISO 8601 timestamp
   * @param receivedBefore? Filter to emails received on or before this ISO 8601 timestamp
   * @param count? Number of results to return (default: 10, max: 1000)
   * @param headersOnly? Return headers only: Graph is asked for no body preview or body, and none is
   *                     returned. For privileged or legal mail. Default: false
   */
  m365_email_messages_search(params?: { query?: string; folder?: string; folderId?: string; from?: string; to?: string }): Promise<CallResult>;
  // optional (7): subject, hasAttachments, unreadOnly, receivedAfter, receivedBefore, ...

  /**
   * Lists the protected list: the folders and categories no write tool will change, the file it comes
   * from, whether it is enforced, and what each folder entry covers beneath it now. Read-only; the list
   * is changed only by editing the file.
   */
  m365_email_protected_list(params?: Record<string, never>): Promise<CallResult>;

  /**
   * Counts the messages in one folder by sender domain, most first, with the distinct senders at each,
   * optionally narrowed by the terms m365_email_messages_search takes. With headerContains, also counts
   * per domain the messages whose headers contain any of the strings (as the rule predicate does, e.g.
   * "List-Unsubscribe" for bulk mail) and those whose headers do not. Reads only each sender, its
   * received time and, for headerContains, its headers; never returns a subject, body, preview, address
   * or header value. Scans up to count messages (default and max 1000) and says when it stopped at that
   * limit.
   *
   * @param folder? Folder to count: a well-known name like 'inbox' or a full path like 'Top/Sub'
   *                (default: 'inbox')
   * @param folderId? Explicit Graph folder ID, used instead of folder
   * @param query? Free text or KQL, as in m365_email_messages_search
   * @param from? Sender address or name (matched as a phrase)
   * @param to? Address or name in the To field (matched as a phrase)
   * @param subject? Words in the subject (matched as a phrase)
   * @param hasAttachments? Count only emails with attachments
   * @param unreadOnly? Count only unread emails
   * @param receivedAfter? Count emails received on or after this ISO 8601 timestamp
   * @param receivedBefore? Count emails received on or before this ISO 8601 timestamp
   * @param headerContains? Also count, per domain, messages whose headers (name or value) contain any of
   *                        these strings, case-insensitively, such as "List-Unsubscribe"
   * @param count? Most messages to scan (default and max: 1000)
   */
  m365_email_sender_domains_count(params?: { folder?: string; folderId?: string; query?: string; from?: string; to?: string }): Promise<CallResult>;
  // optional (7): subject, hasAttachments, unreadOnly, receivedAfter, receivedBefore, ...

  /**
   * Creates a new mail folder
   *
   * @param name Name of the folder to create
   * @param parentFolder? Optional parent folder path (default is root)
   */
  m365_email_folder_create(params: { name: string; parentFolder?: string }): Promise<CallResult>;

  /**
   * Deletes an existing mail folder. `dry_run` defaults to true — pass false to actually delete.
   *
   * @param folder Folder to delete. Use a full custom path like 'Top/Sub'
   * @param dry_run? Preview only; do not delete. Default true — pass false to actually delete.
   */
  m365_email_folder_delete(params: { folder: string; dry_run?: boolean }): Promise<CallResult>;

  /**
   * Renames an existing mail folder
   *
   * @param folder Folder to rename. Use a full custom path like 'Top/Sub'
   * @param newName New leaf name for the folder
   */
  m365_email_folder_rename(params: { folder: string; newName: string }): Promise<CallResult>;

  /**
   * Lists mail folders in your Outlook account
   *
   * @param includeItemCounts? Include counts of total and unread items
   * @param includeChildren? Include child folders in hierarchy
   */
  m365_email_folders_list(params?: { includeItemCounts?: boolean; includeChildren?: boolean }): Promise<CallResult>;

  /**
   * Moves up to 200 emails to a folder in one call. Every message is checked against the protected list
   * first, all or nothing; the moves then run four at a time, Graph's limit per mailbox, and the result
   * reports each message with its new id or its error.
   *
   * @param emailIds IDs of the emails to move: a list, or a comma-separated string; at most 200
   * @param targetFolder Folder path to move emails to
   * @param sourceFolder? Optional source folder path (default is inbox)
   */
  m365_email_messages_move(params: { emailIds: unknown; targetFolder: string; sourceFolder?: string }): Promise<CallResult>;

  /**
   * Creates a mail search folder: a saved search shown as a folder, which holds no mail of its own. Give
   * the parent as parentFolder or parentFolderId, the folders to search as sourceFolders and/or
   * sourceFolderIds, and a Graph message filterQuery such as "categories/any(c:c eq 'Project')". To
   * search the whole mailbox pass sourceFolders: ["msgfolderroot"] with includeNestedFolders: true.
   * Refuses a name that already exists under the same parent.
   *
   * @param name Display name of the search folder
   * @param parentFolder? Parent folder: a well-known name or full path. Give this or parentFolderId
   * @param parentFolderId? Parent folder id, from m365_email_folders_list
   * @param sourceFolders? Folders to search, as well-known names or full paths; "msgfolderroot" is the
   *                       whole mailbox
   * @param sourceFolderIds? Folders to search, by id
   * @param includeNestedFolders Search the subfolders of every source folder too
   * @param filterQuery OData filter over messages, e.g. "categories/any(c:c eq 'Project/Alpha')"
   */
  m365_email_search_folder_create(params: { name: string; parentFolder?: string; parentFolderId?: string; includeNestedFolders: boolean; filterQuery: string }): Promise<CallResult>;
  // optional (2): sourceFolders, sourceFolderIds

  /**
   * Deletes one mail search folder by id, removing the saved search but no mail. Refuses any folder that
   * is not a search folder. `dry_run` defaults to true — pass false to actually delete.
   *
   * @param id Id of the search folder, from m365_email_search_folders_list
   * @param dry_run? Preview only; do not delete. Default true — pass false to actually delete.
   */
  m365_email_search_folder_delete(params: { id: string; dry_run?: boolean }): Promise<CallResult>;

  /**
   * Lists mail search folders under a parent (at any depth) or, with no parent, across the whole
   * mailbox, with each one's id, path, parent, filter query, source folder ids and includeNestedFolders
   *
   * @param parentFolder? Limit to this folder: a well-known name or full path
   * @param parentFolderId? Limit to this folder, by id
   */
  m365_email_search_folders_list(params?: { parentFolder?: string; parentFolderId?: string }): Promise<CallResult>;

  /**
   * Create a new folder in OneDrive
   *
   * @param path? Parent folder path (e.g., '/Documents'). Defaults to root.
   * @param name Name of the new folder
   */
  m365_onedrive_folder_create(params: { path?: string; name: string }): Promise<CallResult>;

  /**
   * Delete a file or folder from OneDrive. `dry_run` defaults to true — pass false to actually delete;
   * dry-run fetches the item metadata and returns name/size.
   *
   * @param itemId? ID of the item to delete
   * @param path? Path to the item (alternative to itemId)
   * @param dry_run? Preview only; do not delete. Default true — pass false to actually delete.
   */
  m365_onedrive_item_delete(params?: { itemId?: string; path?: string; dry_run?: boolean }): Promise<CallResult>;

  /**
   * Get a download URL for a file in OneDrive. Either 'itemId' or 'path' must be provided.
   *
   * @param itemId? ID of the item to download
   * @param path? Path to the file (alternative to itemId)
   */
  m365_onedrive_item_download(params?: { itemId?: string; path?: string }): Promise<CallResult>;

  /**
   * Create a sharing link for a file or folder in OneDrive
   *
   * @param itemId? ID of the item to share
   * @param path? Path to the item (alternative to itemId)
   * @param type? Link type: 'view' (default), 'edit', or 'embed'
   * @param scope? Link scope: 'anonymous' (default) or 'organization'
   */
  m365_onedrive_item_share(params?: { itemId?: string; path?: string; type?: "view" | "edit" | "embed"; scope?: "anonymous" | "organization" }): Promise<CallResult>;

  /**
   * Upload a small file (< 4MB) to OneDrive
   *
   * @param path Destination path including filename (e.g., '/Documents/myfile.txt')
   * @param content File content to upload
   * @param conflictBehavior? Behavior when file exists: 'rename' (default), 'replace', or 'fail'
   */
  m365_onedrive_item_upload(params: { path: string; content: string; conflictBehavior?: "rename" | "replace" | "fail" }): Promise<CallResult>;

  /**
   * Upload a large file (> 4MB) to OneDrive using chunked upload
   *
   * @param path Destination path including filename (e.g., '/Documents/largefile.zip')
   * @param content File content to upload
   * @param conflictBehavior? Behavior when file exists: 'rename' (default), 'replace', or 'fail'
   */
  m365_onedrive_item_upload_large(params: { path: string; content: string; conflictBehavior?: "rename" | "replace" | "fail" }): Promise<CallResult>;

  /**
   * List files and folders in OneDrive at a specific path
   *
   * @param path? Path to list (e.g., '/Documents', '/Photos'). Defaults to root.
   * @param count? Number of items to retrieve (default: 25, max: 50)
   */
  m365_onedrive_items_list(params?: { path?: string; count?: number }): Promise<CallResult>;

  /**
   * Search for files in OneDrive by name or content
   *
   * @param query Search query to find files
   * @param count? Number of results to return (default: 25, max: 50)
   */
  m365_onedrive_items_search(params: { query: string; count?: number }): Promise<CallResult>;

  /**
   * Creates an inbox rule. Conditions match sender addresses or sender text such as a domain, subject
   * text, header text such as List-Unsubscribe, attachments or meeting mail; exceptions skip mail the
   * same way; actions move, mark read, assign categories or stop later rules. Refused when the rule
   * names a protected folder or category.
   *
   * @param name Name of the rule to create
   * @param fromAddresses? Comma-separated list of sender email addresses for the rule
   * @param hasAttachments? Whether the rule applies to emails with attachments
   * @param senderContains? Match when the sender address contains any of these strings, such as a
   *                        domain: ["example.com"]
   * @param containsSubject? Subject text the email must contain: one string, or a list of which any one
   *                         matches
   * @param headerContains? Match when the message headers contain any of these strings, such as
   *                        "List-Unsubscribe" for bulk mail
   * @param isMeetingRequest? Match meeting requests
   * @param isMeetingResponse? Match meeting responses
   * @param categories? Categories to assign
   * @param stopProcessingRules? Stop later rules from running on matching mail; may be the only action,
   *                             for an exemption rule
   * @param exceptions? Mail the rule must not act on, even when its conditions match
   * @param moveToFolder? Name of the folder to move matching emails to
   * @param markAsRead? Whether to mark matching emails as read
   * @param isEnabled? Whether the rule should be enabled after creation (default: true)
   * @param sequence? Order in which the rule is executed (lower numbers run first, default: 100). Graph
   *                  rejects negative values.
   */
  m365_email_rule_create(params: { name: string; fromAddresses?: string; hasAttachments?: boolean; senderContains?: string[]; containsSubject?: unknown }): Promise<CallResult>;
  // optional (10): headerContains, isMeetingRequest, isMeetingResponse, categories, stopProcessingRules, ...

  /**
   * Deletes an inbox rule. Refused when the rule touches a protected folder or category. Preview by
   * default.
   *
   * @param ruleId? ID of the rule (from m365_email_rules_list)
   * @param ruleName? Exact name of the rule, when it is unique
   * @param dry_run? Preview only by default; pass false to delete the rule
   */
  m365_email_rule_delete(params?: { ruleId?: string; ruleName?: string; dry_run?: boolean }): Promise<CallResult>;

  /**
   * Updates an inbox rule: rename, enable or disable, reorder, or change its conditions, exceptions and
   * actions. Fields given replace those fields only, and an empty list clears one; the rest of the rule
   * is kept. Refused when the rule touches a protected folder or category, before or after. Preview by
   * default.
   *
   * @param ruleId? ID of the rule (from m365_email_rules_list)
   * @param ruleName? Exact name of the rule, when it is unique
   * @param name? New name
   * @param isEnabled? Enable (true) or disable (false) the rule
   * @param sequence? New execution order
   * @param fromAddresses? Comma-separated sender addresses
   * @param hasAttachments? Match emails with attachments
   * @param moveToFolder? Folder path to move matching emails to
   * @param markAsRead? Mark matching emails as read
   * @param senderContains? Match when the sender address contains any of these strings, such as a
   *                        domain: ["example.com"]
   * @param containsSubject? Subject text the email must contain: one string, or a list of which any one
   *                         matches
   * @param headerContains? Match when the message headers contain any of these strings, such as
   *                        "List-Unsubscribe" for bulk mail
   * @param isMeetingRequest? Match meeting requests
   * @param isMeetingResponse? Match meeting responses
   * @param categories? Categories to assign
   * @param stopProcessingRules? Stop later rules from running on matching mail; may be the only action,
   *                             for an exemption rule
   * @param exceptions? Mail the rule must not act on, even when its conditions match
   * @param dry_run? Preview only by default; pass false to update the rule
   */
  m365_email_rule_update(params?: { ruleId?: string; ruleName?: string; name?: string; isEnabled?: boolean; sequence?: number }): Promise<CallResult>;
  // optional (13): fromAddresses, hasAttachments, moveToFolder, markAsRead, senderContains, ...

  /**
   * Lists inbox rules in your Outlook account; with includeDetails, each rule's conditions, exceptions
   * and actions
   *
   * @param includeDetails? Include detailed rule conditions and actions
   */
  m365_email_rules_list(params?: { includeDetails?: boolean }): Promise<CallResult>;

  /**
   * Changes the execution order of an existing inbox rule
   *
   * @param ruleName Name of the rule to modify
   * @param sequence New sequence value for the rule (lower numbers run first). Graph rejects negative
   *                 values.
   */
  m365_email_rules_reorder(params: { ruleName: string; sequence: number }): Promise<CallResult>;

  /**
   * Applies the `aged` retention block across the _TRIAGE subfolders, and any other folder a `folder:`
   * term names by full path (`folder:"Projects/Decide"`) — archiving, marking read, deleting, or
   * returning mail for re-evaluation; `thread:filed` and `move:@thread` work here too, and
   * `forwarded-to:<address>` archives a held item once exactly one forward of it to that address exists
   * (two or more are listed in `forwardAmbiguous` and nothing moves). `category:` tests a category,
   * `untag:` removes one, and a `hold` rule leaves its messages alone and lists them in `held`, so a
   * category can shield mail from the disposal rules below it; `category:"Name/*"` tests a prefix.
   * `idle:Nd` holds when the message has not changed for N days (Graph `lastModifiedDateTime`: any
   * change resets it, since Graph records no read time). Outside _TRIAGE the engine acts only on read,
   * unflagged mail, and only by `move:`, keeping categories; anything it refuses is listed in `guarded`.
   * Same batch-bounded, resumable contract as m365_email_routing_triage. Defaults to report mode.
   *
   * @param rules? The rule file contents — either the whole knowledge-base note (rules are read from its
   *               ```rules fences) or a bare list headed `rules v1`. Optional: when omitted the server
   *               reads the note configured as MCP_M365_TRIAGE_RULES_PATH, so a caller need not ship the
   *               whole document on every call.
   * @param rulesPath? Path to the rule note, overriding MCP_M365_TRIAGE_RULES_PATH. Must resolve inside
   *                   MCP_M365_TRIAGE_ROOTS. Ignored when `rules` is supplied.
   * @param trackingPath? Path to the tracking cache, overriding MCP_M365_TRIAGE_TRACKING_PATH. Must
   *                      resolve inside MCP_M365_TRIAGE_ROOTS. The result reports which file was used.
   * @param mode? `report` (default) classifies and reports without touching the mailbox; `live` executes
   *              the actions.
   * @param maxActions? Maximum messages acted on in this call (default 50). Keeps the call inside the
   *                    client timeout; loop while `remaining` is true and `acted` is above zero.
   */
  m365_email_routing_aged(params?: { rules?: string; rulesPath?: string; trackingPath?: string; mode?: "live" | "report"; maxActions?: number }): Promise<CallResult>;

  /**
   * Compares every tracked message against its current folder, reporting messages the user has re-routed
   * by hand and pruning entries that have gone or aged out. Returns the diff for rule induction; writes
   * no suggestions. Batched: call again while `remaining` is above zero — it reaches zero when the sweep
   * has covered every tracked message.
   *
   * @param trackingPath? Path to the tracking cache, overriding MCP_M365_TRIAGE_TRACKING_PATH. Must
   *                      resolve inside MCP_M365_TRIAGE_ROOTS. The result reports which file was used.
   * @param maxEntries? Maximum tracked entries examined in this call (default 50). Call again while
   *                    `remaining` is above zero; it falls to zero at the end of a full sweep.
   */
  m365_email_routing_drift(params?: { trackingPath?: string; maxEntries?: number }): Promise<CallResult>;

  /**
   * Parses a rule file and reports parse errors, unreachable (shadowed) rules, duplicates, broad-rule
   * collisions, party-consolidation opportunities, malformed address patterns, unknown move targets,
   * `move:@thread` without `thread:filed`, `forwarded-to:` values that are not a full address, non-move
   * actions on a folder outside _TRIAGE, undeclared attachment destinations, and declared destinations
   * this server would refuse. No mailbox access — safe to run against a proposed edit before saving it.
   *
   * @param rules? The rule file contents — either the whole knowledge-base note (rules are read from its
   *               ```rules fences) or a bare list headed `rules v1`. Optional: when omitted the server
   *               reads the note configured as MCP_M365_TRIAGE_RULES_PATH, so a caller need not ship the
   *               whole document on every call.
   * @param rulesPath? Path to the rule note, overriding MCP_M365_TRIAGE_RULES_PATH. Must resolve inside
   *                   MCP_M365_TRIAGE_ROOTS. Ignored when `rules` is supplied.
   * @param knownFolders? Folder paths that exist, e.g. `_TRIAGE/111 Partner`. When supplied, every move
   *                      target is checked against it.
   */
  m365_email_routing_lint(params?: { rules?: string; rulesPath?: string; knownFolders?: string[] }): Promise<CallResult>;

  /**
   * Classifies Inbox mail against the `inbound` rule block and applies the first matching rule’s
   * actions. A `thread:filed -> move:@thread` rule files a message where its conversation is already
   * filed, reading the conversation only for messages that reach that rule. `forwarded-to:<address>`
   * holds when exactly one forward of the message to that address exists, searched only for messages
   * whose other conditions in the rule hold. `category:`, `untag:` and `hold` work here as in the aged
   * pass. Batch-bounded and resumable: call repeatedly while the result reports `remaining: true` and a
   * non-zero `acted`. Defaults to report mode.
   *
   * @param rules? The rule file contents — either the whole knowledge-base note (rules are read from its
   *               ```rules fences) or a bare list headed `rules v1`. Optional: when omitted the server
   *               reads the note configured as MCP_M365_TRIAGE_RULES_PATH, so a caller need not ship the
   *               whole document on every call.
   * @param rulesPath? Path to the rule note, overriding MCP_M365_TRIAGE_RULES_PATH. Must resolve inside
   *                   MCP_M365_TRIAGE_ROOTS. Ignored when `rules` is supplied.
   * @param trackingPath? Path to the tracking cache, overriding MCP_M365_TRIAGE_TRACKING_PATH. Must
   *                      resolve inside MCP_M365_TRIAGE_ROOTS. The result reports which file was used.
   * @param mode? `report` (default) classifies and reports without touching the mailbox; `live` executes
   *              the actions.
   * @param maxActions? Maximum messages acted on in this call (default 50). Keeps the call inside the
   *                    client timeout; loop while `remaining` is true and `acted` is above zero.
   */
  m365_email_routing_triage(params?: { rules?: string; rulesPath?: string; trackingPath?: string; mode?: "live" | "report"; maxActions?: number }): Promise<CallResult>;
}

export type HnrMcpM365Client = HnrMcpM365Tools & { close(): Promise<void> };

export interface CreateClientOptions {
  runtime?: RuntimeInstance;
  configPath?: string;
  rootDir?: string;
}

export async function createHnrMcpM365Client(options: CreateClientOptions = {}): Promise<HnrMcpM365Client> {
  const runtime = options.runtime ?? (await createRuntime({
    configPath: options.configPath,
    rootDir: options.rootDir,
  }));
  const ownsRuntime = !options.runtime;
  const proxy = createServerProxy(runtime, "hnr-mcp-m365");
  const tools = proxy as typeof proxy & { [K in keyof HnrMcpM365Tools]: (params: unknown) => Promise<CallResult> };
  const client: HnrMcpM365Client = {
    async m365_about(params) {
      return tools.m365_about(params === undefined ? {} : params);
    },

    async m365_auth_start(params) {
      return tools.m365_auth_start(params === undefined ? {} : params);
    },

    async m365_auth_status(params) {
      return tools.m365_auth_status(params === undefined ? {} : params);
    },

    async m365_calendar_availability_get(params) {
      return tools.m365_calendar_availability_get(params === undefined ? {} : params);
    },

    async m365_calendar_event_create(params) {
      return tools.m365_calendar_event_create(params === undefined ? {} : params);
    },

    async m365_calendar_event_delete(params) {
      return tools.m365_calendar_event_delete(params === undefined ? {} : params);
    },

    async m365_calendar_events_list(params) {
      return tools.m365_calendar_events_list(params === undefined ? {} : params);
    },

    async m365_email_attachment_get(params) {
      return tools.m365_email_attachment_get(params === undefined ? {} : params);
    },

    async m365_email_attachments_list(params) {
      return tools.m365_email_attachments_list(params === undefined ? {} : params);
    },

    async m365_email_categories_list(params) {
      return tools.m365_email_categories_list(params === undefined ? {} : params);
    },

    async m365_email_category_create(params) {
      return tools.m365_email_category_create(params === undefined ? {} : params);
    },

    async m365_email_category_update(params) {
      return tools.m365_email_category_update(params === undefined ? {} : params);
    },

    async m365_email_draft_create(params) {
      return tools.m365_email_draft_create(params === undefined ? {} : params);
    },

    async m365_email_draft_forward(params) {
      return tools.m365_email_draft_forward(params === undefined ? {} : params);
    },

    async m365_email_draft_reply(params) {
      return tools.m365_email_draft_reply(params === undefined ? {} : params);
    },

    async m365_email_draft_reply_all(params) {
      return tools.m365_email_draft_reply_all(params === undefined ? {} : params);
    },

    async m365_email_message_delete(params) {
      return tools.m365_email_message_delete(params === undefined ? {} : params);
    },

    async m365_email_message_get(params) {
      return tools.m365_email_message_get(params === undefined ? {} : params);
    },

    async m365_email_message_mark_read(params) {
      return tools.m365_email_message_mark_read(params === undefined ? {} : params);
    },

    async m365_email_messages_categorise(params) {
      return tools.m365_email_messages_categorise(params === undefined ? {} : params);
    },

    async m365_email_messages_delta(params) {
      return tools.m365_email_messages_delta(params === undefined ? {} : params);
    },

    async m365_email_messages_list(params) {
      return tools.m365_email_messages_list(params === undefined ? {} : params);
    },

    async m365_email_messages_search(params) {
      return tools.m365_email_messages_search(params === undefined ? {} : params);
    },

    async m365_email_protected_list(params) {
      return tools.m365_email_protected_list(params === undefined ? {} : params);
    },

    async m365_email_sender_domains_count(params) {
      return tools.m365_email_sender_domains_count(params === undefined ? {} : params);
    },

    async m365_email_folder_create(params) {
      return tools.m365_email_folder_create(params === undefined ? {} : params);
    },

    async m365_email_folder_delete(params) {
      return tools.m365_email_folder_delete(params === undefined ? {} : params);
    },

    async m365_email_folder_rename(params) {
      return tools.m365_email_folder_rename(params === undefined ? {} : params);
    },

    async m365_email_folders_list(params) {
      return tools.m365_email_folders_list(params === undefined ? {} : params);
    },

    async m365_email_messages_move(params) {
      return tools.m365_email_messages_move(params === undefined ? {} : params);
    },

    async m365_email_search_folder_create(params) {
      return tools.m365_email_search_folder_create(params === undefined ? {} : params);
    },

    async m365_email_search_folder_delete(params) {
      return tools.m365_email_search_folder_delete(params === undefined ? {} : params);
    },

    async m365_email_search_folders_list(params) {
      return tools.m365_email_search_folders_list(params === undefined ? {} : params);
    },

    async m365_onedrive_folder_create(params) {
      return tools.m365_onedrive_folder_create(params === undefined ? {} : params);
    },

    async m365_onedrive_item_delete(params) {
      return tools.m365_onedrive_item_delete(params === undefined ? {} : params);
    },

    async m365_onedrive_item_download(params) {
      return tools.m365_onedrive_item_download(params === undefined ? {} : params);
    },

    async m365_onedrive_item_share(params) {
      return tools.m365_onedrive_item_share(params === undefined ? {} : params);
    },

    async m365_onedrive_item_upload(params) {
      return tools.m365_onedrive_item_upload(params === undefined ? {} : params);
    },

    async m365_onedrive_item_upload_large(params) {
      return tools.m365_onedrive_item_upload_large(params === undefined ? {} : params);
    },

    async m365_onedrive_items_list(params) {
      return tools.m365_onedrive_items_list(params === undefined ? {} : params);
    },

    async m365_onedrive_items_search(params) {
      return tools.m365_onedrive_items_search(params === undefined ? {} : params);
    },

    async m365_email_rule_create(params) {
      return tools.m365_email_rule_create(params === undefined ? {} : params);
    },

    async m365_email_rule_delete(params) {
      return tools.m365_email_rule_delete(params === undefined ? {} : params);
    },

    async m365_email_rule_update(params) {
      return tools.m365_email_rule_update(params === undefined ? {} : params);
    },

    async m365_email_rules_list(params) {
      return tools.m365_email_rules_list(params === undefined ? {} : params);
    },

    async m365_email_rules_reorder(params) {
      return tools.m365_email_rules_reorder(params === undefined ? {} : params);
    },

    async m365_email_routing_aged(params) {
      return tools.m365_email_routing_aged(params === undefined ? {} : params);
    },

    async m365_email_routing_drift(params) {
      return tools.m365_email_routing_drift(params === undefined ? {} : params);
    },

    async m365_email_routing_lint(params) {
      return tools.m365_email_routing_lint(params === undefined ? {} : params);
    },

    async m365_email_routing_triage(params) {
      return tools.m365_email_routing_triage(params === undefined ? {} : params);
    },

    async close() {
      if (ownsRuntime) {
        await runtime.close("hnr-mcp-m365").catch(() => {});
      }
    },
  };
  return client;
}

