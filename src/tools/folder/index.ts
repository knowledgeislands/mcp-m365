/**
 * Folder management module for MCP M365 server.
 */
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import {
  folderListResultSchema,
  handleCreateFolder,
  handleCreateSearchFolder,
  handleDeleteFolder,
  handleDeleteSearchFolder,
  handleListFolders,
  handleListSearchFolders,
  handleMoveEmails,
  handleRenameFolder,
  MAX_MOVE_MESSAGES,
  searchFolderListResultSchema
} from '../../main/folder/index.js'
import type { GraphContext } from '../../main/graph-client/index.js'
import { DESTRUCTIVE_REMOTE, READ_ONLY_REMOTE, WRITE_IDEMPOTENT_REMOTE, WRITE_REMOTE } from '../../utils/annotations.js'
import { graphIdSchema } from '../../utils/odata-helpers.js'

const folderRefSchema = z
  .string()
  .min(1)
  .max(1024)
  .describe(
    "A well-known folder name (inbox, drafts, sentitems, deleteditems, junkemail, archive, outbox, msgfolderroot, searchfolders) or a full custom path such as 'Top/Sub'"
  )

export const registerFolderTools = (server: McpServer, ctx: GraphContext): void => {
  server.registerTool(
    'm365_email_folder_create',
    {
      description: 'Creates a new mail folder',
      inputSchema: z
        .object({
          name: z.string().describe('Name of the folder to create'),
          parentFolder: z.string().optional().describe('Optional parent folder path (default is root)')
        })
        .strict(),
      annotations: WRITE_REMOTE
    },
    (args) => handleCreateFolder(ctx, args)
  )

  server.registerTool(
    'm365_email_folder_delete',
    {
      description: 'Deletes an existing mail folder. `dry_run` defaults to true — pass false to actually delete.',
      inputSchema: z
        .object({
          folder: z.string().min(1).describe("Folder to delete. Use a full custom path like 'Top/Sub'"),
          dry_run: z
            .boolean()
            .optional()
            .describe('Preview only; do not delete. Default true — pass false to actually delete.')
        })
        .strict(),
      annotations: DESTRUCTIVE_REMOTE
    },
    (args) => handleDeleteFolder(ctx, args)
  )

  server.registerTool(
    'm365_email_folder_rename',
    {
      description: 'Renames an existing mail folder',
      inputSchema: z
        .object({
          folder: z.string().describe("Folder to rename. Use a full custom path like 'Top/Sub'"),
          newName: z.string().describe('New leaf name for the folder')
        })
        .strict(),
      annotations: WRITE_IDEMPOTENT_REMOTE
    },
    (args) => handleRenameFolder(ctx, args)
  )

  server.registerTool(
    'm365_email_folders_list',
    {
      description: 'Lists mail folders in your Outlook account',
      inputSchema: z
        .object({
          includeItemCounts: z.boolean().optional().describe('Include counts of total and unread items'),
          includeChildren: z.boolean().optional().describe('Include child folders in hierarchy')
        })
        .strict(),
      outputSchema: folderListResultSchema,
      annotations: READ_ONLY_REMOTE
    },
    (args) => handleListFolders(ctx, args)
  )

  server.registerTool(
    'm365_email_messages_move',
    {
      description: `Moves up to ${MAX_MOVE_MESSAGES} emails to a folder in one call. Every message is checked against the protected list first, all or nothing; the moves then run four at a time, Graph's limit per mailbox, and the result reports each message with its new id or its error.`,
      inputSchema: z
        .object({
          emailIds: z
            .union([
              z
                .string()
                .min(1)
                .max(MAX_MOVE_MESSAGES * 256),
              z.array(graphIdSchema).min(1).max(MAX_MOVE_MESSAGES)
            ])
            .describe(`IDs of the emails to move: a list, or a comma-separated string; at most ${MAX_MOVE_MESSAGES}`),
          targetFolder: z.string().describe('Folder path to move emails to'),
          sourceFolder: z.string().optional().describe('Optional source folder path (default is inbox)')
        })
        .strict(),
      annotations: WRITE_IDEMPOTENT_REMOTE
    },
    (args) => handleMoveEmails(ctx, args)
  )

  server.registerTool(
    'm365_email_search_folder_create',
    {
      description:
        'Creates a mail search folder: a saved search shown as a folder, which holds no mail of its own. ' +
        'Give the parent as parentFolder or parentFolderId, the folders to search as sourceFolders and/or sourceFolderIds, ' +
        'and a Graph message filterQuery such as "categories/any(c:c eq \'Project\')". ' +
        'To search the whole mailbox pass sourceFolders: ["msgfolderroot"] with includeNestedFolders: true. ' +
        'Refuses a name that already exists under the same parent.',
      inputSchema: z
        .object({
          name: z.string().min(1).max(255).describe('Display name of the search folder'),
          parentFolder: folderRefSchema
            .optional()
            .describe('Parent folder: a well-known name or full path. Give this or parentFolderId'),
          parentFolderId: graphIdSchema.optional().describe('Parent folder id, from m365_email_folders_list'),
          sourceFolders: z
            .array(folderRefSchema)
            .max(50)
            .optional()
            .describe('Folders to search, as well-known names or full paths; "msgfolderroot" is the whole mailbox'),
          sourceFolderIds: z.array(graphIdSchema).max(50).optional().describe('Folders to search, by id'),
          includeNestedFolders: z.boolean().describe('Search the subfolders of every source folder too'),
          filterQuery: z
            .string()
            .min(1)
            .max(4096)
            .describe('OData filter over messages, e.g. "categories/any(c:c eq \'Project/Alpha\')"')
        })
        .strict(),
      annotations: WRITE_REMOTE
    },
    (args) => handleCreateSearchFolder(ctx, args)
  )

  server.registerTool(
    'm365_email_search_folder_delete',
    {
      description:
        'Deletes one mail search folder by id, removing the saved search but no mail. Refuses any folder that is not a ' +
        'search folder. `dry_run` defaults to true — pass false to actually delete.',
      inputSchema: z
        .object({
          id: graphIdSchema.describe('Id of the search folder, from m365_email_search_folders_list'),
          dry_run: z
            .boolean()
            .optional()
            .describe('Preview only; do not delete. Default true — pass false to actually delete.')
        })
        .strict(),
      annotations: DESTRUCTIVE_REMOTE
    },
    (args) => handleDeleteSearchFolder(ctx, args)
  )

  server.registerTool(
    'm365_email_search_folders_list',
    {
      description:
        'Lists mail search folders under a parent (at any depth) or, with no parent, across the whole mailbox, ' +
        "with each one's id, path, parent, filter query, source folder ids and includeNestedFolders",
      inputSchema: z
        .object({
          parentFolder: folderRefSchema.optional().describe('Limit to this folder: a well-known name or full path'),
          parentFolderId: graphIdSchema.optional().describe('Limit to this folder, by id')
        })
        .strict(),
      outputSchema: searchFolderListResultSchema,
      annotations: READ_ONLY_REMOTE
    },
    (args) => handleListSearchFolders(ctx, args)
  )
}
