---
ki-id: KI-MCP-M365-TOOL-021
ki-area: TOOL
title: Large attachments
ki-project: m365-routing
ki-priority: medium
ki-size: m
ki-assignee: work/ki.tools
ki-status: cancelled
ki-resolution: rejected
ki-blocks: []
ki-blocked-by: []
ki-baseline-ref: null
ki-created-at: 2026-11-26T02:55:00Z
ki-updated-at: 2026-12-27T20:00:08Z
---

# KI-MCP-M365-TOOL-021: Large attachments

## Goal

An attachment larger than the download cap can be saved to disk rather than refused.

## Context

`m365_email_attachment_get` downloads a file attachment only up to 256 KiB as base64, with no way to save a larger one. mcp-gsuite already writes to disk above its configurable cap, through `gsuite_email_attachment_save`.

## Boundary

- **In:** an attachment save to disk above the cap, on the pattern of mcp-gsuite's `gsuite_email_attachment_save`, under the access gate and annotations this repository's `AGENTS.md` sets.
- **Out:** `conversationId` on list, read and search results, sending, which the draft-only invariant forbids, and the importer in `ki-muninn`.

## Cancelled

Cancelled on 27 December 2026 with Kris's agreement, in the Knowledge Islands roadmap cut: it is a new feature with nobody waiting on it. It leaves no outstanding change.

## Discussion

Captured as triage for Kris to adopt or cancel.
