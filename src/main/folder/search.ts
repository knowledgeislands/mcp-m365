/**
 * Mail search folders: Microsoft Graph's `mailSearchFolder`, a saved search
 * that Exchange keeps populated and shows as a folder.
 *
 * A search folder holds no mail of its own: it is a view over its source
 * folders, so deleting one removes the saved search and never a message.
 * The delete handler nonetheless reads the folder first and refuses anything
 * whose `@odata.type` is not `mailSearchFolder`, since the same Graph
 * `DELETE me/mailFolders/{id}` would delete an ordinary folder and its mail.
 *
 * Folder references follow the conventions the other folder tools use: a
 * well-known name such as `inbox` or `msgfolderroot`, or a full custom path
 * such as `Projects/2026`, or an explicit Graph id passed separately.
 */
import { z } from 'zod'
import { AUTH_REQUIRED_MESSAGE } from '../../utils/errors.js'
import { errorResult, errorText } from '../../utils/results.js'
import { callGraphAPI, callGraphAPIPaginated, type GraphContext } from '../graph-client/index.js'
import { guardWrite } from '../protected/index.js'
import { getFolderIdByName } from './folder-utils.js'

const SEARCH_FOLDER_TYPE = '#microsoft.graph.mailSearchFolder'

/**
 * Well-known folder names Graph accepts in place of an id, keyed by the lower-case
 * reference a caller may give. `sent`, `deleted` and `junk` are the aliases the
 * message tools already accept. `msgfolderroot` is the top of the mailbox, so a
 * search over it with nested folders included covers every mail folder.
 */
export const SEARCH_FOLDER_WELL_KNOWN: Readonly<Record<string, string>> = {
  inbox: 'inbox',
  drafts: 'drafts',
  sent: 'sentitems',
  sentitems: 'sentitems',
  deleted: 'deleteditems',
  deleteditems: 'deleteditems',
  junk: 'junkemail',
  junkemail: 'junkemail',
  archive: 'archive',
  outbox: 'outbox',
  msgfolderroot: 'msgfolderroot',
  searchfolders: 'searchfolders'
}

interface ResolvedFolder {
  id: string
  label: string
}

const isSearchFolder = (folder: any): boolean => folder?.['@odata.type'] === SEARCH_FOLDER_TYPE

const isAuthError = (error: any): boolean =>
  error?.message === 'Authentication required' || error?.message === 'UNAUTHORIZED'

/**
 * Resolve a folder reference to its Graph id: a well-known name first, as the
 * message tools do, then a full slash-delimited path. Returns null when the
 * path is absent or ambiguous; a Graph failure on a well-known name throws.
 */
const resolveFolderRef = async (
  ctx: GraphContext,
  accessToken: string,
  ref: string
): Promise<ResolvedFolder | null> => {
  const wellKnown = SEARCH_FOLDER_WELL_KNOWN[ref.trim().toLowerCase()]
  if (wellKnown) {
    const folder = await callGraphAPI(ctx.graphApiEndpoint, accessToken, 'GET', `me/mailFolders/${wellKnown}`, null, {
      $select: 'id,displayName'
    })
    return folder?.id ? { id: String(folder.id), label: wellKnown } : null
  }
  const id = await getFolderIdByName(ctx.graphApiEndpoint, accessToken, ref)
  return id ? { id, label: ref } : null
}

/** Every folder a `childFolders` endpoint returns, unselected so derived types keep their properties. */
const listChildren = async (ctx: GraphContext, accessToken: string, endpoint: string): Promise<any[]> => {
  const page = await callGraphAPIPaginated(ctx.graphApiEndpoint, accessToken, 'GET', endpoint, { $top: 100 })
  return Array.isArray(page?.value) ? page.value : []
}

const summarise = (folder: any, path: string) => ({
  id: String(folder.id),
  displayName: String(folder.displayName ?? ''),
  path,
  parentFolderId: folder.parentFolderId ?? null,
  filterQuery: folder.filterQuery ?? null,
  sourceFolderIds: Array.isArray(folder.sourceFolderIds) ? folder.sourceFolderIds.map(String) : [],
  includeNestedFolders: folder.includeNestedFolders === true,
  isSupported: folder.isSupported ?? null
})

const describeFolder = (s: ReturnType<typeof summarise>): string =>
  [
    `- ${s.path} (id: ${s.id})`,
    `  filter: ${s.filterQuery ?? '(none)'}`,
    `  sources: ${s.sourceFolderIds.length ? s.sourceFolderIds.join(', ') : '(none)'}${s.includeNestedFolders ? ', nested folders included' : ''}`
  ].join('\n')

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export const handleCreateSearchFolder = async (ctx: GraphContext, args: any = {}): Promise<any> => {
  const name = typeof args.name === 'string' ? args.name.trim() : ''
  const filterQuery = typeof args.filterQuery === 'string' ? args.filterQuery.trim() : ''
  const parentFolder = typeof args.parentFolder === 'string' ? args.parentFolder.trim() : ''
  const parentFolderId = typeof args.parentFolderId === 'string' ? args.parentFolderId : ''
  const sourceFolders: string[] = Array.isArray(args.sourceFolders) ? args.sourceFolders : []
  const sourceFolderIds: string[] = Array.isArray(args.sourceFolderIds) ? args.sourceFolderIds : []
  const includeNestedFolders = args.includeNestedFolders

  if (!name) return errorText('Search folder name is required.')
  if (!filterQuery) return errorText('filterQuery is required.')
  if (typeof includeNestedFolders !== 'boolean') return errorText('includeNestedFolders (true or false) is required.')
  if (parentFolder && parentFolderId) return errorText('Give either parentFolder or parentFolderId, not both.')
  if (!parentFolder && !parentFolderId) return errorText('A parent is required: give parentFolder or parentFolderId.')
  if (sourceFolders.length + sourceFolderIds.length === 0) {
    return errorText(
      'At least one source folder is required. For the whole mailbox, pass sourceFolders: ["msgfolderroot"] with includeNestedFolders: true.'
    )
  }

  try {
    const accessToken = await ctx.ensureAuthenticated()

    const parent = parentFolderId
      ? { id: parentFolderId, label: `id ${parentFolderId}` }
      : await resolveFolderRef(ctx, accessToken, parentFolder)
    if (!parent) {
      return errorText(`Parent folder "${parentFolder}" was not found or is ambiguous. Nothing was created.`)
    }

    const sources: string[] = [...sourceFolderIds]
    const unresolved: string[] = []
    for (const ref of sourceFolders) {
      const resolved = await resolveFolderRef(ctx, accessToken, ref)
      if (resolved) sources.push(resolved.id)
      else unresolved.push(ref)
    }
    if (unresolved.length) {
      return errorText(
        `Source folder${unresolved.length > 1 ? 's' : ''} not found or ambiguous: ${unresolved.map((r) => `"${r}"`).join(', ')}. Nothing was created.`
      )
    }

    // A folder created beneath a protected one would join its subtree.
    const refused = await guardWrite(ctx, accessToken, 'm365_email_search_folder_create', { folderIds: [parent.id] })
    if (refused) return refused

    const wanted = name.toLowerCase()
    const existing = (await listChildren(ctx, accessToken, `me/mailFolders/${parent.id}/childFolders`)).find(
      (f) =>
        String(f.displayName ?? '')
          .trim()
          .toLowerCase() === wanted
    )
    if (existing) {
      const kind = isSearchFolder(existing) ? 'a search folder' : 'an ordinary mail folder'
      return errorText(
        `A folder named "${existing.displayName}" already exists under ${parent.label} (${kind}, id: ${existing.id}). Nothing was created.`
      )
    }

    const created = await callGraphAPI(
      ctx.graphApiEndpoint,
      accessToken,
      'POST',
      `me/mailFolders/${parent.id}/childFolders`,
      {
        '@odata.type': 'microsoft.graph.mailSearchFolder',
        displayName: name,
        includeNestedFolders,
        sourceFolderIds: [...new Set(sources)],
        filterQuery
      }
    )

    if (!created?.id) {
      return errorText("Failed to create the search folder: Graph didn't return a folder id.")
    }

    const summary = summarise(created, `${parent.label}/${name}`)
    return {
      content: [
        {
          type: 'text',
          text: `Created search folder "${name}" under ${parent.label}.\n${describeFolder(summary)}\nExchange fills a new search folder in the background, so it may show few messages at first.`
        }
      ]
    }
  } catch (error: any) {
    if (isAuthError(error)) return errorText(AUTH_REQUIRED_MESSAGE)
    return errorResult('creating search folder', error)
  }
}

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

const searchFolderItemSchema = z
  .object({
    id: z.string(),
    displayName: z.string(),
    path: z.string(),
    parentFolderId: z.string().nullable(),
    filterQuery: z.string().nullable(),
    sourceFolderIds: z.array(z.string()),
    includeNestedFolders: z.boolean(),
    isSupported: z.boolean().nullable()
  })
  .loose()

/**
 * Shape of the `structuredContent` returned by `handleListSearchFolders`, and
 * the `outputSchema` declared by `m365_email_search_folders_list`.
 */
export const searchFolderListResultSchema = z
  .object({
    type: z.literal('search-folder-list'),
    success: z.boolean(),
    scope: z.string(),
    returnedCount: z.number(),
    items: z.array(searchFolderItemSchema)
  })
  .loose()

/** Walk a folder subtree, collecting its search folders with their paths. */
const collectSearchFolders = async (
  ctx: GraphContext,
  accessToken: string,
  endpoint: string,
  prefix: string,
  out: Array<ReturnType<typeof summarise>>
): Promise<void> => {
  for (const folder of await listChildren(ctx, accessToken, endpoint)) {
    const name = String(folder.displayName ?? '')
    const path = prefix ? `${prefix}/${name}` : name
    if (isSearchFolder(folder)) out.push(summarise(folder, path))
    if (Number(folder.childFolderCount) > 0) {
      await collectSearchFolders(ctx, accessToken, `me/mailFolders/${folder.id}/childFolders`, path, out)
    }
  }
}

export const handleListSearchFolders = async (ctx: GraphContext, args: any = {}): Promise<any> => {
  const parentFolder = typeof args.parentFolder === 'string' ? args.parentFolder.trim() : ''
  const parentFolderId = typeof args.parentFolderId === 'string' ? args.parentFolderId : ''

  if (parentFolder && parentFolderId) return errorText('Give either parentFolder or parentFolderId, not both.')

  try {
    const accessToken = await ctx.ensureAuthenticated()
    const items: Array<ReturnType<typeof summarise>> = []
    let scope: string

    if (parentFolder || parentFolderId) {
      const parent = parentFolderId
        ? { id: parentFolderId, label: `id ${parentFolderId}` }
        : await resolveFolderRef(ctx, accessToken, parentFolder)
      if (!parent) return errorText(`Parent folder "${parentFolder}" was not found or is ambiguous.`)
      scope = parent.label
      await collectSearchFolders(ctx, accessToken, `me/mailFolders/${parent.id}/childFolders`, parent.label, items)
    } else {
      scope = 'mailbox'
      // The mail folder tree, then Outlook's own Search Folders root, which sits
      // outside it. A mailbox without that root answers 404, which means none.
      await collectSearchFolders(ctx, accessToken, 'me/mailFolders', '', items)
      try {
        await collectSearchFolders(
          ctx,
          accessToken,
          'me/mailFolders/searchfolders/childFolders',
          'searchfolders',
          items
        )
      } catch (error: any) {
        if (!/status 404\b/.test(String(error?.message))) throw error
      }
    }

    const text = items.length
      ? `Found ${items.length} search folder${items.length === 1 ? '' : 's'} in ${scope}:\n\n${items.map(describeFolder).join('\n')}`
      : `No search folders found in ${scope}.`
    return {
      content: [{ type: 'text', text }],
      structuredContent: { type: 'search-folder-list', success: true, scope, returnedCount: items.length, items }
    }
  } catch (error: any) {
    if (isAuthError(error)) return errorText(AUTH_REQUIRED_MESSAGE)
    return errorResult('listing search folders', error)
  }
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

export const handleDeleteSearchFolder = async (ctx: GraphContext, args: any = {}): Promise<any> => {
  const id = typeof args.id === 'string' ? args.id : ''
  const dry_run = args.dry_run !== false

  if (!id) return errorText('Search folder id is required.')

  try {
    const accessToken = await ctx.ensureAuthenticated()

    // Read the folder unselected, so its @odata.type and search properties come back.
    const folder = await callGraphAPI(ctx.graphApiEndpoint, accessToken, 'GET', `me/mailFolders/${id}`)
    if (!isSearchFolder(folder)) {
      const type = folder?.['@odata.type'] ?? 'mailFolder'
      return errorText(
        `NOT_A_SEARCH_FOLDER: "${folder?.displayName ?? id}" (id: ${id}, type: ${type}) is not a search folder. This tool deletes only search folders, never a mail folder or its mail. Nothing was deleted.`
      )
    }

    // Checked on the preview too, so a dry run shows the refusal the real call would meet.
    const refused = await guardWrite(ctx, accessToken, 'm365_email_search_folder_delete', { folderIds: [id] })
    if (refused) return refused

    const summary = summarise(folder, String(folder.displayName ?? id))
    if (dry_run) {
      return {
        content: [
          {
            type: 'text',
            text: `[dry_run] would delete search folder "${summary.displayName}" (id: ${summary.id}).\n${describeFolder(summary)}\nDeleting a search folder removes only the saved search; no message is moved or deleted. Pass dry_run: false to delete.`
          }
        ]
      }
    }

    await callGraphAPI(ctx.graphApiEndpoint, accessToken, 'DELETE', `me/mailFolders/${id}`)
    return {
      content: [{ type: 'text', text: `Deleted search folder "${summary.displayName}" (id: ${summary.id}).` }]
    }
  } catch (error: any) {
    if (isAuthError(error)) return errorText(AUTH_REQUIRED_MESSAGE)
    return errorResult('deleting search folder', error)
  }
}
