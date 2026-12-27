# Changelog

All notable changes are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.15.0] - 2026-12-27

### Added

- `m365_email_sender_domains_count` takes `headerContains`, a list of strings matched case-insensitively against each header's name and value as the rule predicate is, and returns per domain `withHeader` and `withoutHeader` beside `messages` and `senders`, with totals. With it, the list request selects only `from`, `receivedDateTime` and `internetMessageHeaders`, 100 messages a page within the 1,000 cap; only the match result is kept, so no subject, body, preview or header value is returned. `receivedAfter` narrows the count as before.

## [0.14.0] - 2026-12-27

### Added

- Header conditions on rules: `m365_email_rule_create` and `m365_email_rule_update` take `headerContains`, Graph's `headerContains` predicate, as a condition and in `exceptions`, so a rule can catch bulk mail by its `List-Unsubscribe` header. On update it merges like the other list fields, and an empty list clears it. `m365_email_rules_list` with `includeDetails` shows it as `Header contains:`.
- Headers-only listing: `m365_email_messages_list` and `m365_email_messages_search` take `headersOnly`, which leaves `bodyPreview` out of the Graph `$select` and drops any body field from the result, for legal mail.
- Categories on listings: list and search select each message's `categories`, return them in `structuredContent` and show a `Categories:` line in the text; the output schemas name them.
- `m365_email_sender_domains_count`: counts the messages in one folder by sender domain, with the distinct senders at each, optionally narrowed by the terms search takes. It selects only `from`, returns domains rather than addresses, and scans up to 1,000 messages.

### Changed

- `m365_email_messages_move` moves up to 200 messages a call, given as a list or a comma-separated string, with repeats dropped. Every message is still checked against the protected list before any moves; the moves then run four at a time, Graph's per-mailbox limit, and the result reports each message with its new id or its error.

## [0.13.0] - 2026-12-27

### Added

- Native Outlook rule fields on `m365_email_rule_create` and `m365_email_rule_update`: `senderContains` matches sender text such as a domain; `containsSubject` takes a list as well as one string; `isMeetingRequest` and `isMeetingResponse` match meeting mail; `stopProcessingRules` stops later rules and may be a rule's only action, so an exemption rule can sit ahead of them; and an `exceptions` block takes `senderContains`, `subjectContains`, `isMeetingRequest` and `isMeetingResponse`. Create now takes `categories`, as update already did, and is refused when they name a protected category. `m365_email_rules_list` with `includeDetails` shows every one of these, exceptions on their own line. Every change is additive; no field forwards or redirects mail.

## [0.12.1] - 2026-12-23

### Fixed

- Saving tokens no longer fails with ENOENT when the token store's folder is missing: the folder is now created (recursive, mode 0700) before the temporary file is written. An existing folder keeps its permissions.

## [0.12.0] - 2026-12-06

### Added

- Flag times on reads: `m365_email_messages_delta` returns each changed message's follow-up `flag` (`flagStatus`, with `dueDateTime` and `completedDateTime` where set), omitted when Graph sent no status; `m365_email_message_get` shows `Flag due:` and `Flag completed:` lines where set; the list and search output schemas name the two times. Every change is additive. (KI-MCP-M365-TOOL-033)

### Changed

- Graph concurrency: `callGraphAPI` now shares one limit of 4 concurrent requests per mailbox across every caller, so a protected-list lookup beside a folder walk can no longer exceed Graph's limit and be throttled. The folder child-fetch fan-out is 4, down from 5. (KI-MCP-M365-TOOL-032)
- The `Mail.Send` scope note in the configuration and the Azure app registration guide is corrected.

## [0.11.0] - 2026-12-03

The server no longer asks for `Mail.Send`. Sign in again after upgrading, so the new token is consented without it; a session issued under the old scope list keeps it until then.

### Added

- Aged pass, any folder: in the `aged` block, a `folder:` value with a `/` names a full mailbox path, so `m365_email_routing_aged` can move mail on from a folder outside `_TRIAGE`, read in its own window; a bare name is still a `_TRIAGE` subfolder. Outside `_TRIAGE` the engine acts only on read, unflagged mail and only by `move:`, so nothing is deleted and categories stay, whatever the rule says; anything it refuses is listed in `guarded`. The lint refuses a rule that names such a folder with any other action, as `outside-triage-action`.
- `idle:Nd` routing predicate: holds when a message has not changed for N days, by Graph's `lastModifiedDateTime`. Graph records no read time, so any change resets it, not only reading.
- Category prefixes: `category:"Name/*"` holds for any category starting `Name/`. With a categories block, a prefix must cover a declared name.
- Message flags: `m365_email_messages_list` and `m365_email_messages_search` return each message's follow-up `flag` in `structuredContent`, and mark flagged and completed mail in their text; `m365_email_message_get` shows the flag status.
- Search folders: `m365_email_search_folder_create` creates a saved search under a parent folder, over source folders given by well-known name, path or id (`msgfolderroot` with nested folders for the whole mailbox), and refuses a duplicate name under the same parent; `m365_email_search_folders_list` lists them under a folder or across the mailbox with their filters and sources; `m365_email_search_folder_delete` deletes one by id, previews by default, and refuses any folder that is not a search folder. All three honour the protected list and need no new permission.
- Category colours: `m365_email_category_update` changes the colour of an existing master category, named by `displayName` or `id`, using the same preset colours as `m365_email_category_create`. It refuses an unknown category rather than creating one, honours the protected list, and needs the `MailboxSettings.ReadWrite` scope that category create already needs. Graph cannot rename a category, so the name never changes.

### Changed

- Graph throttling: every Graph call that gets a 429 or 503 waits out `Retry-After`, up to 30 seconds, or backs off 1, 2 and 4 seconds when Graph gives none, and tries again up to three times before failing as before. The protected-list check reads at most four messages at once, Graph's limit per mailbox, instead of five.

### Removed

- `Mail.Send` from the default scope list. The server is draft-only, so a token it holds can no longer send mail.

## [0.10.0] - 2026-11-24

The server is now draft-only: no tool sends anything, and no configuration can make one.

### Removed

- The sending tools `m365_email_message_send`, `m365_email_message_reply`, `m365_email_message_reply_all` and `m365_email_message_forward`. Use `m365_email_draft_create`, `m365_email_draft_reply`, `m365_email_draft_reply_all` and `m365_email_draft_forward`, which save a draft for you to send from Outlook.
- The calendar response tools `m365_calendar_event_accept`, `m365_calendar_event_decline` and `m365_calendar_event_cancel`, since each notifies the organiser or the attendees.
- The `attendees` argument of `m365_calendar_event_create`: Graph invites every attendee of a new event and cannot be told not to.

### Changed

- `m365_calendar_event_create` refuses attendees, so it never sends an invitation.
- `m365_calendar_event_delete` refuses a meeting, meaning any event with attendees or one the caller did not organise, in a preview as well as a live call, so it never sends a cancellation.
- `m365_email_rule_update` refuses to enable a rule that forwards or redirects mail.

### Added

- Protected list: `MCP_M365_PROTECTED_FILE` names a per-account TOML file of folders (by id, with their subfolders) and categories that every mail-changing tool refuses with `PROTECTED_REFUSED`, all or nothing and previews included; the routing engine's live passes leave a protected message untouched. An unusable file refuses every guarded write with `PROTECTED_LIST_INVALID`; no file changes nothing. `m365_email_protected_list` reports the list and what it covers.
- Rules: `m365_email_rule_update` renames, enables or disables, reorders or changes an inbox rule, and `m365_email_rule_delete` deletes one; both preview by default.
- Categories and changes: `m365_email_messages_categorise` sets, adds or removes categories on messages, `m365_email_categories_list` and `m365_email_category_create` read and extend the master category list, and `m365_email_messages_delta` reads a folder's mail changes since a checkpoint, headers only.
- Device-code authentication against Microsoft 365, with status reporting.
- Mail: list, search, read, draft, move, delete, mark read, and folder management.
- Calendar: list, create, and delete personal events.
- Aged-message routing reports.
- Thread-follow routing: the `thread:filed` predicate and the `move:@thread` target file a message with the rest of its conversation. Rule files without `thread:` are unaffected.
- Forwarded-to routing: the `forwarded-to:<address>` predicate holds when exactly one forward of a message to that address exists, so a held item is archived once it has been handed on. Ambiguous forwards are reported and never applied. Rule files without `forwarded-to:` are unaffected.
- Category-aware routing: the `category:<name>` predicate, the `untag:<name>` action and the `hold` action let a category shield mail from later rules and lapse on a timer. Held messages are reported in `held` and never acted on. An optional ` ```categories v1 ` block declares the names rules may use, and a run refuses an undeclared one. `tag:` no longer adds a case variant of a category the message already carries. Rule files without these terms route as before.

### Fixed

- Message searches now send Graph the query form it accepts, with each quoted value escaped inside the outer search string. The `forwarded-to:` lookup no longer fails with a syntax error, and `m365_email_messages_search` applies every term or returns an error instead of silently falling back to a looser search or to recent mail.
