/**
 * Graph transport for the routing engine.
 *
 * Everything that touches the mailbox lives here so the parser, matcher and
 * lint stay pure. Two rules govern this layer:
 *
 * - **Identity is re-resolved before every mutation.** A stored Graph id is a
 *   hint; Graph reissues ids on folder moves, so acting on a stale id either
 *   fails or — worse — hits the wrong message. {@link resolveMessageId} checks
 *   the hint against subject + sender + received and falls back to a search.
 * - **A move invalidates the id it was given.** The id returned by the move is
 *   threaded into any remaining actions for that message.
 */
import { errMessage } from '../../utils/errors.js'
import { kqlPropertyClause, messageSearchQuery } from '../../utils/kql.js'
import type { AttachmentSaver } from '../attachments/save.js'
import { getAllFolders } from '../email/folder-utils.js'
import type { GraphContext } from '../graph-client/index.js'
import { callGraphAPI } from '../graph-client/index.js'
import { type EnforcedProtection, findHits, PROTECTED_REFUSED } from '../protected/index.js'
import { resolveMoveTarget } from './folders.js'
import { normaliseSubject } from './lookups.js'
import { TRIAGE_EXPAND, TRIAGE_SELECT_FIELDS, toEmailRecord } from './message.js'
import { identityKey } from './tracking.js'
import type { Action, EmailRecord } from './types.js'

/** Full-path ↔ id views of the mail folder tree. */
export interface FolderMap {
  /** Lower-cased full path → folder id. */
  idByPath: Map<string, string>
  /** Folder id → full path, original casing. */
  pathById: Map<string, string>
  /** Every folder path, original casing. */
  paths: string[]
}

/** Build the folder map once per run. Folder ids are stable; paths are what the rule file talks about. */
export const buildFolderMap = async (ctx: GraphContext, accessToken: string): Promise<FolderMap> => {
  const folders = await getAllFolders(ctx.graphApiEndpoint, accessToken)
  const byId = new Map<string, any>(folders.map((folder: any) => [folder.id, folder]))

  const pathOf = (folder: any): string => {
    const segments: string[] = []
    let current: any = folder
    const guard = new Set<string>()
    while (current && !guard.has(current.id)) {
      guard.add(current.id)
      segments.unshift(current.displayName)
      current = byId.get(current.parentFolderId)
    }
    return segments.join('/')
  }

  const idByPath = new Map<string, string>()
  const pathById = new Map<string, string>()
  const paths: string[] = []
  for (const folder of folders) {
    const full = pathOf(folder)
    idByPath.set(full.toLowerCase(), folder.id)
    pathById.set(folder.id, full)
    paths.push(full)
  }

  return { idByPath, pathById, paths: paths.sort() }
}

/** Immediate children of a folder path, as full paths. Used to enumerate the `_TRIAGE` subfolders for the aged pass. */
export const childPaths = (map: FolderMap, parentPath: string): string[] => {
  const prefix = `${parentPath}/`
  return map.paths.filter(
    (p) => p.toLowerCase().startsWith(prefix.toLowerCase()) && !p.slice(prefix.length).includes('/')
  )
}

/**
 * Graph filter for a folder the aged pass reads outside `_TRIAGE`: read mail
 * that is not flagged, so unread and flagged mail never fills the window. Graph
 * wants the `$orderby` property to lead the filter, hence the always-true bound.
 */
export const READ_UNFLAGGED_FILTER =
  "receivedDateTime ge 1970-01-01T00:00:00Z and isRead eq true and flag/flagStatus ne 'flagged'"

/**
 * Read messages from a folder, oldest first so repeated batched runs make
 * monotonic progress. `readUnflaggedOnly` asks Graph for read, unflagged mail
 * only; the engine guard still checks each message itself.
 */
export const listFolderMessages = async (
  ctx: GraphContext,
  accessToken: string,
  folderId: string,
  top: number,
  readUnflaggedOnly = false
): Promise<any[]> => {
  const response: any = await callGraphAPI(
    ctx.graphApiEndpoint,
    accessToken,
    'GET',
    `me/mailFolders/${folderId}/messages`,
    null,
    {
      $top: top,
      $select: TRIAGE_SELECT_FIELDS,
      $expand: TRIAGE_EXPAND,
      $orderby: 'receivedDateTime asc',
      ...(readUnflaggedOnly ? { $filter: READ_UNFLAGGED_FILTER } : {})
    }
  )
  return Array.isArray(response?.value) ? response.value : []
}

/** `[received, received + 1s)` as Graph datetime literals, or null when the timestamp will not parse. */
const receivedWindow = (received: string): { from: string; to: string } | null => {
  const start = new Date(received)
  if (Number.isNaN(start.getTime())) return null
  const from = new Date(Math.floor(start.getTime() / 1000) * 1000)
  const to = new Date(from.getTime() + 1000)
  return { from: from.toISOString(), to: to.toISOString() }
}

const sameMessage = (record: EmailRecord, candidate: any): boolean =>
  identityKey(record) === identityKey(toEmailRecord(candidate))

/** Fields every identity lookup needs, plus the current folder so the drift scan needs only one round trip per entry. */
const IDENTITY_SELECT = 'id,subject,from,receivedDateTime,parentFolderId'

/**
 * Find the message Graph currently holds for a record, by identity.
 *
 * The cached id is tried first and accepted only when the message it returns
 * still carries the same subject, sender and received timestamp. Otherwise the
 * mailbox is searched by received timestamp — an exact, indexed filter — and
 * the candidates are matched on full identity.
 */
export const findMessage = async (ctx: GraphContext, accessToken: string, record: EmailRecord): Promise<any | null> => {
  if (record.id) {
    try {
      const message: any = await callGraphAPI(
        ctx.graphApiEndpoint,
        accessToken,
        'GET',
        `me/messages/${record.id}`,
        null,
        { $select: IDENTITY_SELECT }
      )
      if (sameMessage(record, message)) return message
    } catch {
      // Stale id — fall through to the identity search.
    }
  }

  if (!record.received) return null

  // Graph keeps receivedDateTime to sub-second precision but serialises it to
  // whole seconds, so an exact `eq` against the value it handed back never
  // matches. A one-second window does, and the identity match narrows it.
  const window = receivedWindow(record.received)
  if (!window) return null

  try {
    const response: any = await callGraphAPI(ctx.graphApiEndpoint, accessToken, 'GET', 'me/messages', null, {
      $filter: `receivedDateTime ge ${window.from} and receivedDateTime lt ${window.to}`,
      $select: IDENTITY_SELECT,
      $top: 50
    })
    const candidates: any[] = Array.isArray(response?.value) ? response.value : []
    return candidates.find((candidate) => sameMessage(record, candidate)) ?? null
  } catch {
    return null
  }
}

/** Most conversation members read for one thread-follow lookup. A longer thread is decided by its newest messages. */
const CONVERSATION_TOP = 25

/**
 * Every message in a conversation, newest first, across all folders.
 *
 * Graph requires the `$orderby` property to lead the `$filter` when the two
 * are combined, so the filter opens with an always-true `receivedDateTime`
 * bound. Ids in the result are only hints, as everywhere in this engine: the
 * caller excludes the message itself by identity.
 */
export const listConversation = async (
  ctx: GraphContext,
  accessToken: string,
  conversationId: string
): Promise<any[]> => {
  const response: any = await callGraphAPI(ctx.graphApiEndpoint, accessToken, 'GET', 'me/messages', null, {
    $filter: `receivedDateTime ge 1970-01-01T00:00:00Z and conversationId eq '${conversationId.replaceAll("'", "''")}'`,
    $orderby: 'receivedDateTime desc',
    $select: IDENTITY_SELECT,
    $top: CONVERSATION_TOP
  })
  return Array.isArray(response?.value) ? response.value : []
}

/** The signed-in user's addresses, lower-cased: who "the mailbox owner" is for `forwarded-to:`. Read, not configured. */
export const mailboxOwner = async (ctx: GraphContext, accessToken: string): Promise<string[]> => {
  const me: any = await callGraphAPI(ctx.graphApiEndpoint, accessToken, 'GET', 'me', null, {
    $select: 'mail,userPrincipalName'
  })
  const addresses = [me?.mail, me?.userPrincipalName].filter(
    (address): address is string => typeof address === 'string' && address.includes('@')
  )
  return [...new Set(addresses.map((address) => address.toLowerCase()))]
}

/** Most candidates read for one forward search. */
const FORWARD_SEARCH_TOP = 50

/** What the forward filter tests, and `internetMessageId` so two copies of one forward count once. */
const FORWARD_SELECT = 'id,subject,from,toRecipients,ccRecipients,receivedDateTime,hasAttachments,internetMessageId'

/**
 * Candidate forwards of a message to `address`.
 *
 * Graph's `$search` matches words, not exact values, and cannot be combined
 * with `$filter` or `$orderby`, so it only narrows the field: the sender, the
 * exact recipient, the subject and the received window are decided by the pure
 * filter in `lookups.ts`. The query is `recipients:"<address>" AND
 * subject:"<normalised subject>"`, quoted as `utils/kql.ts` sets out.
 */
export const searchForwards = async (
  ctx: GraphContext,
  accessToken: string,
  address: string,
  subject: string
): Promise<any[]> => {
  const clauses = [kqlPropertyClause('recipients', address), kqlPropertyClause('subject', normaliseSubject(subject))]
  const response: any = await callGraphAPI(ctx.graphApiEndpoint, accessToken, 'GET', 'me/messages', null, {
    $search: messageSearchQuery(clauses.filter((clause): clause is string => clause !== null)),
    $select: FORWARD_SELECT,
    $top: FORWARD_SEARCH_TOP
  })
  return Array.isArray(response?.value) ? response.value : []
}

/** A message's attachment file names. Names only — no content is read. */
export const attachmentNames = async (ctx: GraphContext, accessToken: string, messageId: string): Promise<string[]> => {
  const response: any = await callGraphAPI(
    ctx.graphApiEndpoint,
    accessToken,
    'GET',
    `me/messages/${messageId}/attachments`,
    null,
    { $select: 'name' }
  )
  const listed: any[] = Array.isArray(response?.value) ? response.value : []
  return listed.map((attachment) => attachment?.name).filter((name): name is string => typeof name === 'string')
}

/** Identity-resolved Graph id, or null when the message is gone. */
export const resolveMessageId = async (
  ctx: GraphContext,
  accessToken: string,
  record: EmailRecord
): Promise<string | null> => {
  const message = await findMessage(ctx, accessToken, record)
  return message ? String(message.id) : null
}

/**
 * What applying actions needs: Graph access, plus — when a rule uses
 * `save-attachments:` — the saver and the destinations the note declared.
 * Narrower than `TriageContext` so a caller holding only a Graph client — the
 * folder helpers, the tests — still satisfies it.
 */
export interface ActionContext extends GraphContext {
  saveAttachments?: AttachmentSaver
  /** Destination name → path, as declared in the rule note being run. */
  attachmentDestinations?: Readonly<Record<string, string>>
  /** The protected list, resolved once for a live pass; absent when nothing is enforced. */
  protection?: EnforcedProtection
}

export interface AppliedAction {
  action: string
  ok: boolean
  detail?: string
}

/** Actions with no mailbox effect — `suggest` only marks the message for the induction step, and `hold` deliberately leaves it alone. */
const isExecutable = (action: Action): boolean => action.kind !== 'suggest' && action.kind !== 'hold'

/** Does this rule ask for any mailbox mutation at all? */
export const hasExecutableActions = (actions: readonly Action[]): boolean => actions.some(isExecutable)

const applyOne = async (
  ctx: ActionContext,
  accessToken: string,
  messageId: string,
  action: Action,
  map: FolderMap,
  record: EmailRecord
): Promise<{ result: AppliedAction; nextId: string }> => {
  if (action.kind === 'save-attachments') {
    const label = `save-attachments:${action.value}`
    // Absent saver is a failure, not a no-op: the actions after this one
    // dispose of the mail, and the engine stops the chain on failure.
    if (!ctx.saveAttachments)
      return {
        result: { action: label, ok: false, detail: 'this server cannot save attachments' },
        nextId: messageId
      }
    const outcome = await ctx.saveAttachments({
      accessToken,
      messageId,
      record,
      destination: String(action.value),
      destinations: ctx.attachmentDestinations ?? {}
    })
    const saved = outcome.files.map((file) => file.filename).join(', ')
    return {
      result: {
        action: label,
        ok: outcome.ok,
        ...(outcome.ok
          ? { detail: outcome.files.length === 0 ? 'no PDF attachments' : saved }
          : { detail: outcome.detail ?? 'saving attachments failed' })
      },
      nextId: messageId
    }
  }

  if (action.kind === 'move') {
    const target = resolveMoveTarget(action)
    const destinationId = map.idByPath.get(target.toLowerCase())
    if (!destinationId)
      return {
        result: { action: `move:${target}`, ok: false, detail: 'destination folder does not exist' },
        nextId: messageId
      }
    const moved: any = await callGraphAPI(ctx.graphApiEndpoint, accessToken, 'POST', `me/messages/${messageId}/move`, {
      destinationId
    })
    // The move reissues the id; everything after this acts on the new one.
    const nextId = moved?.id ? String(moved.id) : messageId
    return { result: { action: `move:${target}`, ok: true }, nextId }
  }

  if (action.kind === 'mark') {
    const body =
      action.value === 'read' || action.value === 'unread'
        ? { isRead: action.value === 'read' }
        : { flag: { flagStatus: action.value === 'flagged' ? 'flagged' : 'notFlagged' } }
    await callGraphAPI(ctx.graphApiEndpoint, accessToken, 'PATCH', `me/messages/${messageId}`, body)
    return { result: { action: `mark:${action.value}`, ok: true }, nextId: messageId }
  }

  if (action.kind === 'tag' || action.kind === 'untag') {
    const current: any = await callGraphAPI(
      ctx.graphApiEndpoint,
      accessToken,
      'GET',
      `me/messages/${messageId}`,
      null,
      { $select: 'categories' }
    )
    const existing: string[] = Array.isArray(current?.categories) ? current.categories : []
    const value = String(action.value)
    const label = `${action.kind}:${value}`
    // Outlook compares category names case-insensitively, so a case variant
    // is the same category: tag adds none, untag removes it.
    const wanted = value.toLowerCase()
    const present = existing.some((name) => name.toLowerCase() === wanted)
    if (action.kind === 'tag' ? present : !present)
      return {
        result: { action: label, ok: true, detail: present ? 'already present' : 'not present' },
        nextId: messageId
      }
    const categories =
      action.kind === 'tag' ? [...existing, value] : existing.filter((name) => name.toLowerCase() !== wanted)
    await callGraphAPI(ctx.graphApiEndpoint, accessToken, 'PATCH', `me/messages/${messageId}`, { categories })
    return { result: { action: label, ok: true }, nextId: messageId }
  }

  await callGraphAPI(ctx.graphApiEndpoint, accessToken, 'DELETE', `me/messages/${messageId}`)
  return { result: { action: 'delete', ok: true }, nextId: messageId }
}

/**
 * Execute a rule's actions against one message, in the order they were written.
 * Identity is re-resolved first; a failure part-way through leaves the earlier
 * actions applied, which is safe because a re-run reclassifies from the
 * message's current folder.
 */
export const applyActions = async (
  ctx: ActionContext,
  accessToken: string,
  record: EmailRecord,
  actions: readonly Action[],
  map: FolderMap
): Promise<{ applied: AppliedAction[]; resolvedId: string | null }> => {
  const resolvedId = await resolveMessageId(ctx, accessToken, record)
  if (!resolvedId)
    return {
      applied: [{ action: 'resolve', ok: false, detail: 'message no longer found by subject + sender + received' }],
      resolvedId: null
    }

  // The protected list refuses the message's whole action list before any of
  // it runs: its folder or a category it carries, a move into a protected
  // folder, or a protected category tagged or untagged.
  if (ctx.protection) {
    const executable = actions.filter(isExecutable)
    const hits = await findHits(ctx, accessToken, ctx.protection, {
      messageIds: [resolvedId],
      folderIds: executable
        .filter((a) => a.kind === 'move')
        .map((a) => map.idByPath.get(resolveMoveTarget(a).toLowerCase()))
        .filter((id): id is string => Boolean(id)),
      categories: executable.filter((a) => a.kind === 'tag' || a.kind === 'untag').map((a) => String(a.value))
    })
    const first = hits[0]
    if (first)
      return {
        applied: [
          {
            action: 'protected',
            ok: false,
            detail: `${PROTECTED_REFUSED}: protected by ${first.entry.name} (${first.entry.kind} ${first.entry.id}); nothing was changed`
          }
        ],
        resolvedId
      }
  }

  const applied: AppliedAction[] = []
  let messageId = resolvedId
  for (const action of actions) {
    if (!isExecutable(action)) continue
    try {
      const outcome = await applyOne(ctx, accessToken, messageId, action, map, record)
      applied.push(outcome.result)
      messageId = outcome.nextId
      if (!outcome.result.ok) break
    } catch (error) {
      applied.push({ action: action.kind, ok: false, detail: errMessage(error) })
      break
    }
  }
  return { applied, resolvedId }
}
