/**
 * Mail search folders against a fake Graph: the create body, the duplicate
 * refusal, the listing walk, and the delete guard that refuses anything that is
 * not a `mailSearchFolder`.
 */
import type { Mock } from 'vitest'
import { GRAPH_API_ENDPOINT } from '../../config/index.js'
import { callGraphAPI, callGraphAPIPaginated } from '../graph-client/index.js'
import { getFolderIdByName } from './folder-utils.js'
import { handleCreateSearchFolder, handleDeleteSearchFolder, handleListSearchFolders } from './search.js'

vi.mock('../graph-client/index.js')
vi.mock('./folder-utils')

const mockCall = callGraphAPI as Mock
const mockPaged = callGraphAPIPaginated as Mock
const mockFolderId = getFolderIdByName as Mock
const ensureAuthenticated = vi.fn()
const ctx = { graphApiEndpoint: GRAPH_API_ENDPOINT, ensureAuthenticated }

const SEARCH = '#microsoft.graph.mailSearchFolder'
const text = (r: any): string => r.content[0].text
const writes = () => mockCall.mock.calls.filter((c) => c[2] !== 'GET')

/** A fake mailbox: well-known lookups by name, children by endpoint. */
const WELL_KNOWN: Record<string, any> = {
  'me/mailFolders/inbox': { id: 'inbox-id', displayName: 'Inbox' },
  'me/mailFolders/msgfolderroot': { id: 'root-id', displayName: 'Top of Information Store' },
  'me/mailFolders/drafts': {}
}
let children: Record<string, any> = {}

beforeEach(() => {
  vi.clearAllMocks()
  ensureAuthenticated.mockResolvedValue('tok')
  children = {}
  mockFolderId.mockImplementation(async (_e, _t, name: string) => ({ 'Projects/2026': 'p26-id' })[name] ?? null)
  mockCall.mockImplementation(async (_e, _t, method: string, p: string) => {
    if (method === 'GET') return WELL_KNOWN[p] ?? null
    if (method === 'POST') return { id: 'new-sf', parentFolderId: 'inbox-id' }
    return {}
  })
  mockPaged.mockImplementation(async (_e, _t, _m, p: string) => {
    const v = children[p]
    if (v instanceof Error) throw v
    return v === undefined ? { value: [] } : v
  })
})

const VALID = {
  name: 'Project/Alpha',
  parentFolder: 'inbox',
  sourceFolders: ['msgfolderroot'],
  includeNestedFolders: true,
  filterQuery: "categories/any(c:c eq 'Project/Alpha')"
}

describe('handleCreateSearchFolder', () => {
  it('posts a mailSearchFolder under the resolved parent, searching the whole mailbox', async () => {
    const r = await handleCreateSearchFolder(ctx, VALID)

    expect(r.isError).toBeUndefined()
    expect(mockCall).toHaveBeenCalledWith(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/mailFolders/inbox', null, {
      $select: 'id,displayName'
    })
    expect(mockPaged).toHaveBeenCalledWith(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/mailFolders/inbox-id/childFolders', {
      $top: 100
    })
    expect(writes()).toEqual([
      [
        GRAPH_API_ENDPOINT,
        'tok',
        'POST',
        'me/mailFolders/inbox-id/childFolders',
        {
          '@odata.type': 'microsoft.graph.mailSearchFolder',
          displayName: 'Project/Alpha',
          includeNestedFolders: true,
          sourceFolderIds: ['root-id'],
          filterQuery: "categories/any(c:c eq 'Project/Alpha')"
        }
      ]
    ])
    expect(text(r)).toContain('Created search folder "Project/Alpha" under inbox')
    expect(text(r)).toContain('(id: new-sf)')
    // Graph's answer carried no filter or sources, so the summary says so.
    expect(text(r)).toContain('filter: (none)')
    expect(text(r)).toContain('sources: (none)')
  })

  it('takes parent and source ids directly, resolves paths, and de-duplicates sources', async () => {
    mockCall.mockImplementation(async (_e, _t, method: string) =>
      method === 'POST'
        ? {
            id: 'new-sf',
            displayName: 'X',
            filterQuery: 'isRead eq false',
            sourceFolderIds: ['p26-id', 'a-id'],
            includeNestedFolders: false
          }
        : null
    )
    const r = await handleCreateSearchFolder(ctx, {
      name: '  X  ',
      parentFolderId: 'parent-id',
      sourceFolders: ['Projects/2026'],
      sourceFolderIds: ['p26-id', 'a-id'],
      includeNestedFolders: false,
      filterQuery: 'isRead eq false'
    })

    expect(writes()[0]?.[3]).toBe('me/mailFolders/parent-id/childFolders')
    expect(writes()[0]?.[4]).toMatchObject({ displayName: 'X', sourceFolderIds: ['p26-id', 'a-id'] })
    expect(text(r)).toContain('under id parent-id')
    expect(text(r)).toContain('filter: isRead eq false')
    expect(text(r)).toContain('sources: p26-id, a-id\n')
  })

  it('reports the summary with nested folders when Graph echoes the folder back', async () => {
    mockCall.mockImplementation(async (_e, _t, method: string, p: string) =>
      method === 'POST'
        ? { id: 'new-sf', sourceFolderIds: ['root-id'], includeNestedFolders: true, filterQuery: 'f' }
        : WELL_KNOWN[p]
    )
    const r = await handleCreateSearchFolder(ctx, VALID)
    expect(text(r)).toContain('sources: root-id, nested folders included')
  })

  it('refuses a duplicate name under the same parent, whatever its kind, without creating', async () => {
    children['me/mailFolders/inbox-id/childFolders'] = {
      value: [{ id: 'nameless' }, { id: 'sf-1', displayName: 'project/alpha ', '@odata.type': SEARCH }]
    }
    let r = await handleCreateSearchFolder(ctx, VALID)
    expect(r.isError).toBe(true)
    expect(text(r)).toContain('already exists under inbox (a search folder, id: sf-1). Nothing was created.')

    children['me/mailFolders/inbox-id/childFolders'] = { value: [{ id: 'mf-1', displayName: 'Project/Alpha' }] }
    r = await handleCreateSearchFolder(ctx, VALID)
    expect(text(r)).toContain('(an ordinary mail folder, id: mf-1)')
    expect(writes()).toEqual([])
  })

  it('treats a childFolders page without a value as no children', async () => {
    children['me/mailFolders/inbox-id/childFolders'] = null
    const r = await handleCreateSearchFolder(ctx, VALID)
    expect(r.isError).toBeUndefined()
  })

  it.each([
    [{}, 'Search folder name is required.'],
    [{ ...VALID, name: 7 }, 'Search folder name is required.'],
    [{ ...VALID, filterQuery: '  ' }, 'filterQuery is required.'],
    [{ ...VALID, filterQuery: 3 }, 'filterQuery is required.'],
    [{ ...VALID, includeNestedFolders: undefined }, 'includeNestedFolders (true or false) is required.'],
    [{ ...VALID, parentFolderId: 'p' }, 'Give either parentFolder or parentFolderId, not both.'],
    [{ ...VALID, parentFolder: 1, parentFolderId: 2 }, 'A parent is required'],
    [{ ...VALID, sourceFolders: 'msgfolderroot', sourceFolderIds: 'x' }, 'sourceFolders: ["msgfolderroot"]']
  ])('validates its arguments before any call: %o', async (args, message) => {
    const r = await handleCreateSearchFolder(ctx, args)
    expect(r.isError).toBe(true)
    expect(text(r)).toContain(message)
    expect(ensureAuthenticated).not.toHaveBeenCalled()
  })

  it('validates with no arguments at all', async () => {
    const r = await handleCreateSearchFolder(ctx)
    expect(text(r)).toBe('Search folder name is required.')
  })

  it('reports an unknown parent, by path or by a well-known name Graph does not answer', async () => {
    let r = await handleCreateSearchFolder(ctx, { ...VALID, parentFolder: 'Nowhere' })
    expect(text(r)).toBe('Parent folder "Nowhere" was not found or is ambiguous. Nothing was created.')
    r = await handleCreateSearchFolder(ctx, { ...VALID, parentFolder: 'Drafts' })
    expect(text(r)).toContain('Parent folder "Drafts" was not found')
    expect(writes()).toEqual([])
  })

  it('reports unknown sources, singular and plural', async () => {
    let r = await handleCreateSearchFolder(ctx, { ...VALID, sourceFolders: ['Gone'] })
    expect(text(r)).toBe('Source folder not found or ambiguous: "Gone". Nothing was created.')
    r = await handleCreateSearchFolder(ctx, { ...VALID, sourceFolders: ['Gone', 'Lost', 'inbox'] })
    expect(text(r)).toBe('Source folders not found or ambiguous: "Gone", "Lost". Nothing was created.')
    expect(writes()).toEqual([])
  })

  it('reports a create Graph answered without an id', async () => {
    mockCall.mockImplementation(async (_e, _t, method: string, p: string) => (method === 'POST' ? {} : WELL_KNOWN[p]))
    const r = await handleCreateSearchFolder(ctx, VALID)
    expect(text(r)).toBe("Failed to create the search folder: Graph didn't return a folder id.")
  })

  it('maps authentication and Graph failures', async () => {
    ensureAuthenticated.mockRejectedValueOnce(new Error('Authentication required'))
    let r = await handleCreateSearchFolder(ctx, VALID)
    expect(text(r)).toContain('Authentication')

    mockCall.mockRejectedValueOnce(new Error('API call failed with status 400: bad filter'))
    r = await handleCreateSearchFolder(ctx, VALID)
    expect(text(r)).toBe('Error creating search folder: API call failed with status 400: bad filter')

    mockCall.mockRejectedValueOnce(new Error('API call failed with status 401: expired'))
    r = await handleCreateSearchFolder(ctx, VALID)
    expect(text(r)).toContain('Sign in again in a browser')
  })
})

describe('handleListSearchFolders', () => {
  const sf = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
    id,
    displayName: name,
    '@odata.type': SEARCH,
    parentFolderId: 'inbox-id',
    filterQuery: `categories/any(c:c eq '${name}')`,
    sourceFolderIds: ['root-id'],
    includeNestedFolders: true,
    isSupported: true,
    ...extra
  })

  it('walks the whole mailbox and Outlook search-folder root when no parent is given', async () => {
    children['me/mailFolders'] = {
      value: [
        { id: 'inbox-id', displayName: 'Inbox', childFolderCount: 2 },
        { id: 'empty-id', displayName: 'Empty', childFolderCount: 0 }
      ]
    }
    children['me/mailFolders/inbox-id/childFolders'] = {
      value: [sf('sf-1', 'Project/Beta'), { id: 'plain', displayName: 'Plain', childFolderCount: 0 }]
    }
    children['me/mailFolders/searchfolders/childFolders'] = {
      value: [{ id: 'sf-2', '@odata.type': SEARCH }]
    }

    const r = await handleListSearchFolders(ctx, {})

    expect(r.structuredContent).toEqual({
      type: 'search-folder-list',
      success: true,
      scope: 'mailbox',
      returnedCount: 2,
      items: [
        {
          id: 'sf-1',
          displayName: 'Project/Beta',
          path: 'Inbox/Project/Beta',
          parentFolderId: 'inbox-id',
          filterQuery: "categories/any(c:c eq 'Project/Beta')",
          sourceFolderIds: ['root-id'],
          includeNestedFolders: true,
          isSupported: true
        },
        {
          id: 'sf-2',
          displayName: '',
          path: 'searchfolders/',
          parentFolderId: null,
          filterQuery: null,
          sourceFolderIds: [],
          includeNestedFolders: false,
          isSupported: null
        }
      ]
    })
    expect(text(r)).toMatch(/^Found 2 search folders in mailbox:/)
    expect(mockPaged).not.toHaveBeenCalledWith(
      expect.anything(),
      'tok',
      'GET',
      'me/mailFolders/empty-id/childFolders',
      {
        $top: 100
      }
    )
  })

  it('treats a missing Search Folders root as none, but surfaces any other failure', async () => {
    children['me/mailFolders/searchfolders/childFolders'] = new Error('API call failed with status 404: not found')
    let r = await handleListSearchFolders(ctx)
    expect(text(r)).toBe('No search folders found in mailbox.')

    children['me/mailFolders/searchfolders/childFolders'] = new Error('API call failed with status 500: boom')
    r = await handleListSearchFolders(ctx)
    expect(text(r)).toBe('Error listing search folders: API call failed with status 500: boom')

    children['me/mailFolders/searchfolders/childFolders'] = 'not an error'
    mockPaged.mockImplementation(async (_e, _t, _m, p: string) => {
      if (p === 'me/mailFolders/searchfolders/childFolders') throw undefined
      return { value: [] }
    })
    r = await handleListSearchFolders(ctx)
    expect(text(r)).toBe('Error listing search folders: undefined')
  })

  it('lists under a parent by well-known name, path or id', async () => {
    children['me/mailFolders/inbox-id/childFolders'] = { value: [sf('sf-1', 'Project/Gamma')] }
    let r = await handleListSearchFolders(ctx, { parentFolder: 'inbox' })
    expect(r.structuredContent).toMatchObject({
      scope: 'inbox',
      returnedCount: 1,
      items: [{ path: 'inbox/Project/Gamma' }]
    })
    expect(text(r)).toMatch(/^Found 1 search folder in inbox:/)
    expect(text(r)).toContain('sources: root-id, nested folders included')

    r = await handleListSearchFolders(ctx, { parentFolder: 'Projects/2026' })
    expect(r.structuredContent).toMatchObject({ scope: 'Projects/2026', returnedCount: 0 })

    r = await handleListSearchFolders(ctx, { parentFolderId: 'inbox-id' })
    expect(r.structuredContent).toMatchObject({ scope: 'id inbox-id', returnedCount: 1 })
  })

  it('refuses both parent forms, and reports an unknown parent', async () => {
    let r = await handleListSearchFolders(ctx, { parentFolder: 'inbox', parentFolderId: 'x' })
    expect(text(r)).toBe('Give either parentFolder or parentFolderId, not both.')
    r = await handleListSearchFolders(ctx, { parentFolder: 'Nowhere', parentFolderId: 5 })
    expect(text(r)).toBe('Parent folder "Nowhere" was not found or is ambiguous.')
    r = await handleListSearchFolders(ctx, { parentFolder: 9 })
    expect(r.structuredContent).toMatchObject({ scope: 'mailbox' })
  })

  it('maps an authentication failure', async () => {
    ensureAuthenticated.mockRejectedValueOnce(new Error('UNAUTHORIZED'))
    const r = await handleListSearchFolders(ctx, {})
    expect(text(r)).toContain('Authentication')
  })
})

describe('handleDeleteSearchFolder', () => {
  const searchFolder = {
    id: 'sf-1',
    displayName: 'Project/Delta',
    '@odata.type': SEARCH,
    filterQuery: "categories/any(c:c eq 'Project/Delta')",
    sourceFolderIds: ['root-id'],
    includeNestedFolders: true
  }
  const answer = (folder: unknown) =>
    mockCall.mockImplementation(async (_e, _t, method: string) => (method === 'GET' ? folder : {}))

  it('previews by default, reading the folder unselected and changing nothing', async () => {
    answer(searchFolder)
    const r = await handleDeleteSearchFolder(ctx, { id: 'sf-1' })
    expect(mockCall).toHaveBeenCalledWith(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/mailFolders/sf-1')
    expect(writes()).toEqual([])
    expect(text(r)).toMatch(/^\[dry_run\] would delete search folder "Project\/Delta" \(id: sf-1\)/)
    expect(text(r)).toContain('no message is moved or deleted')
  })

  it('deletes a search folder when dry_run is false', async () => {
    answer({ ...searchFolder, displayName: undefined })
    const r = await handleDeleteSearchFolder(ctx, { id: 'sf-1', dry_run: false })
    expect(writes()).toEqual([[GRAPH_API_ENDPOINT, 'tok', 'DELETE', 'me/mailFolders/sf-1']])
    expect(text(r)).toBe('Deleted search folder "" (id: sf-1).')
  })

  it.each([
    ['an ordinary folder, typed by its absent annotation', { id: 'x', displayName: 'Inbox' }, '"Inbox"', 'mailFolder'],
    [
      'a folder of another type',
      { id: 'x', displayName: 'Contacts', '@odata.type': '#microsoft.graph.contactFolder' },
      '"Contacts"',
      '#microsoft.graph.contactFolder'
    ],
    ['the unprefixed type name', { id: 'x', '@odata.type': 'microsoft.graph.mailSearchFolder' }, '"x"', 'microsoft'],
    ['nothing at all', null, '"x"', 'mailFolder']
  ])('refuses %s, live or not, without any write', async (_label, folder, shown, type) => {
    answer(folder)
    const r = await handleDeleteSearchFolder(ctx, { id: 'x', dry_run: false })
    expect(r.isError).toBe(true)
    expect(text(r)).toMatch(/^NOT_A_SEARCH_FOLDER: /)
    expect(text(r)).toContain(shown)
    expect(text(r)).toContain(type)
    expect(text(r)).toContain('Nothing was deleted.')
    expect(writes()).toEqual([])
  })

  it('requires an id', async () => {
    expect(text(await handleDeleteSearchFolder(ctx))).toBe('Search folder id is required.')
    expect(text(await handleDeleteSearchFolder(ctx, { id: 4 }))).toBe('Search folder id is required.')
    expect(ensureAuthenticated).not.toHaveBeenCalled()
  })

  it('maps authentication and Graph failures', async () => {
    ensureAuthenticated.mockRejectedValueOnce(new Error('Authentication required'))
    let r = await handleDeleteSearchFolder(ctx, { id: 'sf-1' })
    expect(text(r)).toContain('Authentication')

    mockCall.mockRejectedValueOnce(new Error('API call failed with status 404: gone'))
    r = await handleDeleteSearchFolder(ctx, { id: 'sf-1' })
    expect(text(r)).toBe('Error deleting search folder: API call failed with status 404: gone')

    mockCall.mockRejectedValueOnce(new Error('API call failed with status 401: expired'))
    r = await handleDeleteSearchFolder(ctx, { id: 'sf-1' })
    expect(text(r)).toContain('Sign in again in a browser')
  })
})
