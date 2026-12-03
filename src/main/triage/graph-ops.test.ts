import type { Mock } from 'vitest'
import { GRAPH_API_ENDPOINT } from '../../config/index.js'
import { getAllFolders } from '../email/folder-utils.js'
import { callGraphAPI } from '../graph-client/index.js'
import type { EnforcedProtection } from '../protected/index.js'
import {
  applyActions,
  attachmentNames,
  buildFolderMap,
  childPaths,
  findMessage,
  hasExecutableActions,
  listConversation,
  listFolderMessages,
  mailboxOwner,
  READ_UNFLAGGED_FILTER,
  resolveMessageId,
  searchForwards
} from './graph-ops.js'
import type { EmailRecord } from './types.js'

vi.mock('../graph-client/index.js', () => ({ callGraphAPI: vi.fn() }))
vi.mock('../email/folder-utils.js', () => ({ getAllFolders: vi.fn() }))

const mockCall = callGraphAPI as Mock
const mockGetAllFolders = getAllFolders as Mock
const ensureAuthenticated = vi.fn()
const ctx = { graphApiEndpoint: GRAPH_API_ENDPOINT, ensureAuthenticated }
const TOKEN = 'token'

const FOLDERS = [
  { id: 'inbox-id', displayName: 'Inbox', parentFolderId: 'root' },
  { id: 'triage-id', displayName: '_TRIAGE', parentFolderId: 'root' },
  { id: 'unknown-id', displayName: '000 Unknown', parentFolderId: 'triage-id' },
  { id: 'emerge-id', displayName: '111 Partner', parentFolderId: 'triage-id' },
  { id: 'deep-id', displayName: 'Nested', parentFolderId: 'emerge-id' }
]

const record = (over: Partial<EmailRecord> = {}): EmailRecord => ({
  subject: 'Subject',
  body: '',
  from: 'a@example.com',
  to: [],
  cc: [],
  received: '2026-08-01T09:00:00Z',
  ...over
})

/** A Graph message matching `record()`. */
const graphMessage = (over: Record<string, unknown> = {}) => ({
  id: 'msg-1',
  subject: 'Subject',
  from: { emailAddress: { address: 'a@example.com' } },
  receivedDateTime: '2026-08-01T09:00:00Z',
  parentFolderId: 'unknown-id',
  ...over
})

beforeEach(() => {
  vi.clearAllMocks()
  mockGetAllFolders.mockResolvedValue(FOLDERS)
})

describe('buildFolderMap', () => {
  it('builds full paths from the parent chain', async () => {
    const map = await buildFolderMap(ctx, TOKEN)
    expect(map.idByPath.get('_triage/111 partner')).toBe('emerge-id')
    expect(map.pathById.get('deep-id')).toBe('_TRIAGE/111 Partner/Nested')
    expect(map.paths).toContain('Inbox')
  })

  it('does not loop on a folder that is its own ancestor', async () => {
    mockGetAllFolders.mockResolvedValue([{ id: 'a', displayName: 'A', parentFolderId: 'a' }])
    expect((await buildFolderMap(ctx, TOKEN)).pathById.get('a')).toBe('A')
  })
})

describe('childPaths', () => {
  it('returns immediate children only', async () => {
    const map = await buildFolderMap(ctx, TOKEN)
    expect(childPaths(map, '_TRIAGE')).toEqual(['_TRIAGE/000 Unknown', '_TRIAGE/111 Partner'])
  })
})

describe('listFolderMessages', () => {
  it('reads oldest first so repeated batched runs make progress', async () => {
    mockCall.mockResolvedValue({ value: [graphMessage()] })
    await listFolderMessages(ctx, TOKEN, 'inbox-id', 10)
    expect(mockCall).toHaveBeenCalledWith(
      GRAPH_API_ENDPOINT,
      TOKEN,
      'GET',
      'me/mailFolders/inbox-id/messages',
      null,
      expect.objectContaining({ $top: 10, $orderby: 'receivedDateTime asc' })
    )
  })

  it('asks Graph for read, unflagged mail only when told to, and never otherwise', async () => {
    mockCall.mockResolvedValue({ value: [] })
    await listFolderMessages(ctx, TOKEN, 'decide-id', 10, true)
    expect(mockCall.mock.calls[0]?.[5]).toMatchObject({
      $orderby: 'receivedDateTime asc',
      $filter: READ_UNFLAGGED_FILTER
    })
    await listFolderMessages(ctx, TOKEN, 'inbox-id', 10)
    expect(mockCall.mock.calls[1]?.[5]).not.toHaveProperty('$filter')
  })

  it('returns an empty list when Graph sends no value array', async () => {
    mockCall.mockResolvedValue({})
    expect(await listFolderMessages(ctx, TOKEN, 'inbox-id', 10)).toEqual([])
  })
})

describe('listConversation', () => {
  it('reads one conversation newest first, with the sort key leading the filter', async () => {
    mockCall.mockResolvedValue({ value: [graphMessage()] })
    expect(await listConversation(ctx, TOKEN, "conv-'1")).toEqual([graphMessage()])
    expect(mockCall).toHaveBeenCalledWith(GRAPH_API_ENDPOINT, TOKEN, 'GET', 'me/messages', null, {
      $filter: "receivedDateTime ge 1970-01-01T00:00:00Z and conversationId eq 'conv-''1'",
      $orderby: 'receivedDateTime desc',
      $select: 'id,subject,from,receivedDateTime,parentFolderId',
      $top: 25
    })
  })

  it('returns an empty list when Graph sends no value array', async () => {
    mockCall.mockResolvedValue({})
    expect(await listConversation(ctx, TOKEN, 'conv-1')).toEqual([])
  })
})

describe('mailboxOwner', () => {
  it('reads the signed-in user once, lower-cased and de-duplicated', async () => {
    mockCall.mockResolvedValue({ mail: 'Kris@Kris.me.uk', userPrincipalName: 'kris@kris.me.uk' })
    expect(await mailboxOwner(ctx, TOKEN)).toEqual(['kris@kris.me.uk'])
    expect(mockCall).toHaveBeenCalledWith(GRAPH_API_ENDPOINT, TOKEN, 'GET', 'me', null, {
      $select: 'mail,userPrincipalName'
    })
  })

  it('keeps both addresses when they differ and ignores anything that is not an address', async () => {
    mockCall.mockResolvedValue({ mail: 'owner@example.com', userPrincipalName: 'owner_example.com#EXT#' })
    expect(await mailboxOwner(ctx, TOKEN)).toEqual(['owner@example.com'])
    mockCall.mockResolvedValue(null)
    expect(await mailboxOwner(ctx, TOKEN)).toEqual([])
  })
})

describe('searchForwards', () => {
  it('searches by recipient and the normalised subject in the escaped form Graph accepts', async () => {
    mockCall.mockResolvedValue({ value: [graphMessage()] })
    expect(await searchForwards(ctx, TOKEN, 'finance@example.com', 'RE: Invoice "42"  due')).toEqual([graphMessage()])
    expect(mockCall).toHaveBeenCalledWith(GRAPH_API_ENDPOINT, TOKEN, 'GET', 'me/messages', null, {
      $search: String.raw`"recipients:\"finance@example.com\" AND subject:\"invoice 42 due\""`,
      $select: 'id,subject,from,toRecipients,ccRecipients,receivedDateTime,hasAttachments,internetMessageId',
      $top: 50
    })
  })

  it('keeps colons, symbols and non-ASCII letters inside the subject phrase', async () => {
    mockCall.mockResolvedValue({ value: [] })
    await searchForwards(ctx, TOKEN, 'finance@example.com', 'FW: Facture n° 12: Café #3\\4')
    expect(mockCall.mock.calls[0]?.[5]).toMatchObject({
      $search: String.raw`"recipients:\"finance@example.com\" AND subject:\"facture n° 12: café #3 4\""`
    })
  })

  it('searches by recipient alone when the subject is only prefixes', async () => {
    mockCall.mockResolvedValue({})
    expect(await searchForwards(ctx, TOKEN, 'finance@example.com', 'FW:')).toEqual([])
    expect(mockCall.mock.calls[0]?.[5]).toMatchObject({ $search: String.raw`"recipients:\"finance@example.com\""` })
  })
})

describe('attachmentNames', () => {
  it('lists names only, dropping entries without one', async () => {
    mockCall.mockResolvedValue({ value: [{ name: 'invoice.pdf' }, {}, null] })
    expect(await attachmentNames(ctx, TOKEN, 'msg-1')).toEqual(['invoice.pdf'])
    expect(mockCall).toHaveBeenCalledWith(GRAPH_API_ENDPOINT, TOKEN, 'GET', 'me/messages/msg-1/attachments', null, {
      $select: 'name'
    })
  })

  it('returns an empty list when Graph sends no value array', async () => {
    mockCall.mockResolvedValue({})
    expect(await attachmentNames(ctx, TOKEN, 'msg-1')).toEqual([])
  })
})

describe('findMessage — identity, not id', () => {
  it('accepts a cached id when the message it returns still has the same identity', async () => {
    mockCall.mockResolvedValue(graphMessage())
    expect(await resolveMessageId(ctx, TOKEN, record({ id: 'msg-1' }))).toBe('msg-1')
    expect(mockCall).toHaveBeenCalledTimes(1)
  })

  it('rejects a cached id that now points at a different message', async () => {
    mockCall
      .mockResolvedValueOnce(graphMessage({ subject: 'Something else' }))
      .mockResolvedValueOnce({ value: [graphMessage({ id: 'msg-2' })] })
    expect(await resolveMessageId(ctx, TOKEN, record({ id: 'msg-1' }))).toBe('msg-2')
  })

  it('falls back to an identity search when the cached id has been reissued', async () => {
    mockCall.mockRejectedValueOnce(new Error('404')).mockResolvedValueOnce({ value: [graphMessage({ id: 'msg-9' })] })
    expect(await resolveMessageId(ctx, TOKEN, record({ id: 'stale' }))).toBe('msg-9')
    expect(mockCall).toHaveBeenLastCalledWith(
      GRAPH_API_ENDPOINT,
      TOKEN,
      'GET',
      'me/messages',
      null,
      expect.objectContaining({
        $filter: 'receivedDateTime ge 2026-08-01T09:00:00.000Z and receivedDateTime lt 2026-08-01T09:00:01.000Z'
      })
    )
  })

  it('searches by identity when there is no cached id at all', async () => {
    mockCall.mockResolvedValue({ value: [graphMessage()] })
    expect(await resolveMessageId(ctx, TOKEN, record())).toBe('msg-1')
  })

  it('returns null when no candidate shares the identity', async () => {
    mockCall.mockResolvedValue({ value: [graphMessage({ from: { emailAddress: { address: 'other@example.com' } } })] })
    expect(await resolveMessageId(ctx, TOKEN, record())).toBeNull()
  })

  it('returns null when the search itself fails', async () => {
    mockCall.mockRejectedValue(new Error('boom'))
    expect(await resolveMessageId(ctx, TOKEN, record())).toBeNull()
  })

  it('returns null when Graph sends no candidates', async () => {
    mockCall.mockResolvedValue({})
    expect(await resolveMessageId(ctx, TOKEN, record())).toBeNull()
  })

  it('returns null without calling Graph when there is no received timestamp to search on', async () => {
    expect(await findMessage(ctx, TOKEN, record({ received: '' }))).toBeNull()
    expect(mockCall).not.toHaveBeenCalled()
  })

  it('returns null without calling Graph when the timestamp will not parse', async () => {
    // The search filter is built from the timestamp, so an unparseable one has
    // no window to search in. Refuse rather than send Graph `Invalid Date`.
    expect(await findMessage(ctx, TOKEN, record({ received: 'not a date' }))).toBeNull()
    expect(mockCall).not.toHaveBeenCalled()
  })
})

describe('hasExecutableActions', () => {
  it('is false for a rule that only marks a message for suggestion', () => {
    expect(hasExecutableActions([{ kind: 'suggest' }])).toBe(false)
    expect(hasExecutableActions([{ kind: 'suggest' }, { kind: 'move', value: 'X' }])).toBe(true)
  })
})

describe('applyActions', () => {
  const withMap = async () => buildFolderMap(ctx, TOKEN)

  it('refuses to act when the message can no longer be identified', async () => {
    mockCall.mockResolvedValue({ value: [] })
    const { applied, resolvedId } = await applyActions(
      ctx,
      TOKEN,
      record(),
      [{ kind: 'move', value: '111 Partner' }],
      await withMap()
    )
    expect(resolvedId).toBeNull()
    expect(applied[0]).toMatchObject({ action: 'resolve', ok: false })
  })

  it('moves a message and threads the reissued id into the actions that follow', async () => {
    const map = await withMap()
    mockCall
      .mockResolvedValueOnce(graphMessage())
      .mockResolvedValueOnce({ id: 'msg-after-move' })
      .mockResolvedValueOnce({})

    const { applied } = await applyActions(
      ctx,
      TOKEN,
      record({ id: 'msg-1' }),
      [
        { kind: 'move', value: '111 Partner' },
        { kind: 'mark', value: 'read' }
      ],
      map
    )

    expect(applied).toEqual([
      { action: 'move:_TRIAGE/111 Partner', ok: true },
      { action: 'mark:read', ok: true }
    ])
    expect(mockCall).toHaveBeenNthCalledWith(2, GRAPH_API_ENDPOINT, TOKEN, 'POST', 'me/messages/msg-1/move', {
      destinationId: 'emerge-id'
    })
    expect(mockCall).toHaveBeenNthCalledWith(3, GRAPH_API_ENDPOINT, TOKEN, 'PATCH', 'me/messages/msg-after-move', {
      isRead: true
    })
  })

  it('keeps the original id when the move response carries none', async () => {
    mockCall.mockResolvedValueOnce(graphMessage()).mockResolvedValueOnce({}).mockResolvedValueOnce({})
    await applyActions(
      ctx,
      TOKEN,
      record({ id: 'msg-1' }),
      [
        { kind: 'move', value: '111 Partner' },
        { kind: 'mark', value: 'read' }
      ],
      await withMap()
    )
    expect(mockCall).toHaveBeenNthCalledWith(3, GRAPH_API_ENDPOINT, TOKEN, 'PATCH', 'me/messages/msg-1', {
      isRead: true
    })
  })

  it('stops when the destination folder does not exist', async () => {
    mockCall.mockResolvedValueOnce(graphMessage())
    const { applied } = await applyActions(
      ctx,
      TOKEN,
      record({ id: 'msg-1' }),
      [
        { kind: 'move', value: 'Nowhere' },
        { kind: 'mark', value: 'read' }
      ],
      await withMap()
    )
    expect(applied).toEqual([
      { action: 'move:_TRIAGE/Nowhere', ok: false, detail: 'destination folder does not exist' }
    ])
  })

  it.each([
    ['read', { isRead: true }],
    ['unread', { isRead: false }],
    ['flagged', { flag: { flagStatus: 'flagged' } }],
    ['unflagged', { flag: { flagStatus: 'notFlagged' } }]
  ])('applies mark:%s', async (value, body) => {
    mockCall.mockResolvedValueOnce(graphMessage()).mockResolvedValueOnce({})
    await applyActions(ctx, TOKEN, record({ id: 'msg-1' }), [{ kind: 'mark', value }], await withMap())
    expect(mockCall).toHaveBeenNthCalledWith(2, GRAPH_API_ENDPOINT, TOKEN, 'PATCH', 'me/messages/msg-1', body)
  })

  it('appends a category without disturbing the ones already there', async () => {
    mockCall
      .mockResolvedValueOnce(graphMessage())
      .mockResolvedValueOnce({ categories: ['Existing'] })
      .mockResolvedValueOnce({})
    await applyActions(ctx, TOKEN, record({ id: 'msg-1' }), [{ kind: 'tag', value: 'Partner' }], await withMap())
    expect(mockCall).toHaveBeenNthCalledWith(3, GRAPH_API_ENDPOINT, TOKEN, 'PATCH', 'me/messages/msg-1', {
      categories: ['Existing', 'Partner']
    })
  })

  it.each(['Partner', 'partner', 'PARTNER'])(
    'does not add a category twice, nor a case variant of one (tag:%s)',
    async (value) => {
      mockCall.mockResolvedValueOnce(graphMessage()).mockResolvedValueOnce({ categories: ['Partner'] })
      const { applied } = await applyActions(
        ctx,
        TOKEN,
        record({ id: 'msg-1' }),
        [{ kind: 'tag', value }],
        await withMap()
      )
      expect(mockCall).toHaveBeenCalledTimes(2)
      expect(applied).toEqual([{ action: `tag:${value}`, ok: true, detail: 'already present' }])
    }
  )

  it('removes a category, matching its case loosely, and keeps the others', async () => {
    mockCall
      .mockResolvedValueOnce(graphMessage())
      .mockResolvedValueOnce({ categories: ['Keep', 'Routed: Judged', 'Other'] })
      .mockResolvedValueOnce({})
    const { applied } = await applyActions(
      ctx,
      TOKEN,
      record({ id: 'msg-1' }),
      [{ kind: 'untag', value: 'Routed: judged', quoted: true }],
      await withMap()
    )
    expect(mockCall).toHaveBeenNthCalledWith(2, GRAPH_API_ENDPOINT, TOKEN, 'GET', 'me/messages/msg-1', null, {
      $select: 'categories'
    })
    expect(mockCall).toHaveBeenNthCalledWith(3, GRAPH_API_ENDPOINT, TOKEN, 'PATCH', 'me/messages/msg-1', {
      categories: ['Keep', 'Other']
    })
    expect(applied).toEqual([{ action: 'untag:Routed: judged', ok: true }])
  })

  it.each([[{ categories: ['Other'] }], [{}]])(
    'makes no write when untag finds nothing to remove (%j)',
    async (current) => {
      mockCall.mockResolvedValueOnce(graphMessage()).mockResolvedValueOnce(current)
      const { applied } = await applyActions(
        ctx,
        TOKEN,
        record({ id: 'msg-1' }),
        [{ kind: 'untag', value: 'Gone' }],
        await withMap()
      )
      expect(mockCall).toHaveBeenCalledTimes(2)
      expect(applied).toEqual([{ action: 'untag:Gone', ok: true, detail: 'not present' }])
    }
  )

  it('treats hold as having no mailbox effect', async () => {
    expect(hasExecutableActions([{ kind: 'hold' }])).toBe(false)
    mockCall.mockResolvedValueOnce(graphMessage())
    const { applied } = await applyActions(ctx, TOKEN, record({ id: 'msg-1' }), [{ kind: 'hold' }], await withMap())
    expect(applied).toEqual([])
    expect(mockCall).toHaveBeenCalledTimes(1)
  })

  it('tolerates a message with no categories field', async () => {
    mockCall.mockResolvedValueOnce(graphMessage()).mockResolvedValueOnce({}).mockResolvedValueOnce({})
    await applyActions(ctx, TOKEN, record({ id: 'msg-1' }), [{ kind: 'tag', value: 'X' }], await withMap())
    expect(mockCall).toHaveBeenNthCalledWith(3, GRAPH_API_ENDPOINT, TOKEN, 'PATCH', 'me/messages/msg-1', {
      categories: ['X']
    })
  })

  it('saves attachments, then lets the disposal that follows run', async () => {
    const saveAttachments = vi.fn().mockResolvedValue({
      ok: true,
      files: [{ filename: '2026-08-13_anthropic_5.14.pdf', source: 'receipt.pdf', amount: '5.14', written: true }]
    })
    mockCall.mockResolvedValueOnce(graphMessage()).mockResolvedValueOnce({ id: 'msg-after-move' })

    const { applied } = await applyActions(
      { ...ctx, saveAttachments, attachmentDestinations: { receipts: '/drive/Receipts' } },
      TOKEN,
      record({ id: 'msg-1' }),
      [
        { kind: 'save-attachments', value: 'receipts' },
        { kind: 'move', value: '111 Partner' }
      ],
      await withMap()
    )

    expect(saveAttachments).toHaveBeenCalledWith({
      accessToken: TOKEN,
      messageId: 'msg-1',
      record: record({ id: 'msg-1' }),
      destination: 'receipts',
      // Declared in the note the run parsed, not configured on the server.
      destinations: { receipts: '/drive/Receipts' }
    })
    expect(applied).toEqual([
      { action: 'save-attachments:receipts', ok: true, detail: '2026-08-13_anthropic_5.14.pdf' },
      { action: 'move:_TRIAGE/111 Partner', ok: true }
    ])
  })

  it('reports a message that had no PDF on it, and still disposes of it', async () => {
    const saveAttachments = vi.fn().mockResolvedValue({ ok: true, files: [] })
    mockCall.mockResolvedValueOnce(graphMessage()).mockResolvedValueOnce({ id: 'msg-after-move' })
    const { applied } = await applyActions(
      { ...ctx, saveAttachments },
      TOKEN,
      record({ id: 'msg-1' }),
      [
        { kind: 'save-attachments', value: 'receipts' },
        { kind: 'move', value: '111 Partner' }
      ],
      await withMap()
    )
    expect(applied[0]).toEqual({ action: 'save-attachments:receipts', ok: true, detail: 'no PDF attachments' })
    expect(applied).toHaveLength(2)
  })

  it('blocks the disposal that follows a failed save', async () => {
    // This is the whole gate: the mail stays where it is, and the next run
    // retries it, rather than being filed away with its receipt lost.
    const saveAttachments = vi.fn().mockResolvedValue({ ok: false, files: [], detail: 'disk full' })
    mockCall.mockResolvedValueOnce(graphMessage())
    const { applied } = await applyActions(
      { ...ctx, saveAttachments },
      TOKEN,
      record({ id: 'msg-1' }),
      [
        { kind: 'save-attachments', value: 'receipts' },
        { kind: 'move', value: '111 Partner' }
      ],
      await withMap()
    )
    expect(applied).toEqual([{ action: 'save-attachments:receipts', ok: false, detail: 'disk full' }])
  })

  it('reports a failure with no detail of its own', async () => {
    const saveAttachments = vi.fn().mockResolvedValue({ ok: false, files: [] })
    mockCall.mockResolvedValueOnce(graphMessage())
    const { applied } = await applyActions(
      { ...ctx, saveAttachments },
      TOKEN,
      record({ id: 'msg-1' }),
      [{ kind: 'save-attachments', value: 'receipts' }],
      await withMap()
    )
    expect(applied[0]?.detail).toBe('saving attachments failed')
  })

  it('fails loudly when the server has no saver, rather than silently not saving', async () => {
    mockCall.mockResolvedValueOnce(graphMessage())
    const { applied } = await applyActions(
      ctx,
      TOKEN,
      record({ id: 'msg-1' }),
      [
        { kind: 'save-attachments', value: 'receipts' },
        { kind: 'move', value: '111 Partner' }
      ],
      await withMap()
    )
    expect(applied).toEqual([
      {
        action: 'save-attachments:receipts',
        ok: false,
        detail: 'this server cannot save attachments'
      }
    ])
  })

  it('deletes', async () => {
    mockCall.mockResolvedValueOnce(graphMessage()).mockResolvedValueOnce({})
    const { applied } = await applyActions(ctx, TOKEN, record({ id: 'msg-1' }), [{ kind: 'delete' }], await withMap())
    expect(applied).toEqual([{ action: 'delete', ok: true }])
    expect(mockCall).toHaveBeenNthCalledWith(2, GRAPH_API_ENDPOINT, TOKEN, 'DELETE', 'me/messages/msg-1')
  })

  it('skips suggest, which has no mailbox effect', async () => {
    mockCall.mockResolvedValueOnce(graphMessage()).mockResolvedValueOnce({ id: 'msg-2' })
    const { applied } = await applyActions(
      ctx,
      TOKEN,
      record({ id: 'msg-1' }),
      [{ kind: 'move', value: '000 Unknown' }, { kind: 'suggest' }],
      await withMap()
    )
    expect(applied).toEqual([{ action: 'move:_TRIAGE/000 Unknown', ok: true }])
  })

  it('records a Graph failure and stops rather than pressing on', async () => {
    mockCall.mockResolvedValueOnce(graphMessage()).mockRejectedValueOnce(new Error('rate limited'))
    const { applied } = await applyActions(
      ctx,
      TOKEN,
      record({ id: 'msg-1' }),
      [{ kind: 'mark', value: 'read' }, { kind: 'delete' }],
      await withMap()
    )
    expect(applied).toEqual([{ action: 'mark', ok: false, detail: 'rate limited' }])
  })

  it('records a thrown non-Error without losing it', async () => {
    mockCall.mockResolvedValueOnce(graphMessage()).mockRejectedValueOnce('just a string')
    const { applied } = await applyActions(ctx, TOKEN, record({ id: 'msg-1' }), [{ kind: 'delete' }], await withMap())
    expect(applied[0]).toMatchObject({ ok: false, detail: 'just a string' })
  })
})

describe('applyActions with the protected list', () => {
  const entry = (kind: 'folder' | 'category', id: string) => ({
    kind,
    id,
    name: id,
    current_name: id,
    subtree: true,
    covers: []
  })
  const protection: EnforcedProtection = {
    mode: 'enforced',
    source: '/list.toml',
    entries: [entry('folder', 'emerge-id'), entry('category', 'Evidence')],
    byFolderId: new Map([
      ['emerge-id', entry('folder', 'emerge-id')],
      ['deep-id', entry('folder', 'emerge-id')]
    ]),
    byCategory: new Map([['evidence', entry('category', 'Evidence')]])
  }
  const guarded = { ...ctx, protection }
  const posts = () => mockCall.mock.calls.filter((call) => call[2] !== 'GET')

  it.each([
    ['a move into a protected folder', [{ kind: 'move', value: '111 Partner' }], graphMessage()],
    ['a protected category tagged', [{ kind: 'tag', value: 'EVIDENCE' }], graphMessage()],
    ['a protected category untagged', [{ kind: 'untag', value: 'evidence' }], graphMessage()],
    ['a message in a protected subfolder', [{ kind: 'delete' }], graphMessage({ parentFolderId: 'deep-id' })],
    [
      'a message carrying a protected category',
      [{ kind: 'mark', value: 'read' }],
      graphMessage({ categories: ['Evidence'] })
    ]
  ] as const)('refuses %s with no change', async (_label, actions, found) => {
    mockCall.mockResolvedValue(found)
    const { applied, resolvedId } = await applyActions(
      guarded,
      TOKEN,
      record({ id: 'msg-1' }),
      actions as any,
      await buildFolderMap(ctx, TOKEN)
    )
    expect(resolvedId).toBe('msg-1')
    expect(applied).toEqual([{ action: 'protected', ok: false, detail: expect.stringMatching(/^PROTECTED_REFUSED: /) }])
    expect(posts()).toEqual([])
  })

  it('runs the actions when nothing they touch is protected', async () => {
    mockCall.mockResolvedValueOnce(graphMessage()).mockResolvedValueOnce(graphMessage()).mockResolvedValue({})
    const { applied } = await applyActions(
      guarded,
      TOKEN,
      record({ id: 'msg-1' }),
      [{ kind: 'suggest' }, { kind: 'move', value: 'Nowhere' }, { kind: 'mark', value: 'read' }],
      await buildFolderMap(ctx, TOKEN)
    )
    expect(applied).toEqual([
      { action: 'move:_TRIAGE/Nowhere', ok: false, detail: 'destination folder does not exist' }
    ])
  })
})
