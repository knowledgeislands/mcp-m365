/**
 * Categorising messages and the master category list. The protected-list
 * refusals are in protected/guards.test.ts; these cover the handlers' own work.
 */
import type { Mock } from 'vitest'
import { GRAPH_API_ENDPOINT } from '../../config/index.js'
import { callGraphAPI } from '../graph-client/index.js'
import {
  handleCategoriseMessages,
  handleCreateCategory,
  handleListCategories,
  handleUpdateCategory,
  nextCategories
} from './categorise.js'

vi.mock('../graph-client/index.js', () => ({ callGraphAPI: vi.fn() }))

const mockCall = callGraphAPI as Mock
const ensureAuthenticated = vi.fn()
const ctx = { graphApiEndpoint: GRAPH_API_ENDPOINT, ensureAuthenticated }
const body = (r: any) => JSON.parse(r.content[0].text)

beforeEach(() => {
  vi.clearAllMocks()
  ensureAuthenticated.mockResolvedValue('tok')
})

describe('nextCategories', () => {
  it('replaces with set, dropping case variants', () => {
    expect(nextCategories(['A'], { set: ['X', 'x', 'Y'] })).toEqual(['x', 'Y'])
  })

  it('removes then adds, case-insensitively, keeping order', () => {
    expect(nextCategories(['A', 'B', 'c'], { remove: ['b'], add: ['C', 'D'] })).toEqual(['A', 'c', 'D'])
  })

  it('leaves the list alone with nothing to do', () => {
    expect(nextCategories(['A'], {})).toEqual(['A'])
  })
})

describe('handleCategoriseMessages', () => {
  it.each([
    [{ add: ['X'] }, 'At least one message id is required.'],
    [{ messageIds: ['m1'], set: ['X'], add: ['Y'] }, 'Give either set, or add and remove, not both.'],
    [{ messageIds: ['m1'], set: ['X'], remove: ['Y'] }, 'Give either set, or add and remove, not both.'],
    [{ messageIds: ['m1'] }, 'Give set, add or remove.'],
    [{ messageIds: ['m1'], add: [], remove: [] }, 'Give set, add or remove.']
  ])('rejects %j', async (args, message) => {
    const r = await handleCategoriseMessages(ctx, args)
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toBe(message)
    expect(ensureAuthenticated).not.toHaveBeenCalled()
  })

  it('reads each message and writes its new categories', async () => {
    mockCall.mockImplementation(async (_e, _t, method: string, p: string) =>
      method === 'GET' ? { id: p, categories: p.endsWith('m1') ? ['Old'] : undefined } : {}
    )
    const r = await handleCategoriseMessages(ctx, { messageIds: ['m1', 'm2'], add: ['New'], remove: ['old'] })
    expect(r.isError).toBeUndefined()
    expect(body(r)).toEqual({
      updated: 2,
      failed: 0,
      results: [
        { id: 'm1', ok: true, categories: ['New'] },
        { id: 'm2', ok: true, categories: ['New'] }
      ]
    })
    expect(mockCall).toHaveBeenCalledWith(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages/m1', null, {
      $select: 'id,categories'
    })
    expect(mockCall).toHaveBeenCalledWith(GRAPH_API_ENDPOINT, 'tok', 'PATCH', 'me/messages/m1', { categories: ['New'] })
  })

  it('reports a per-message failure and carries on', async () => {
    mockCall.mockImplementation(async (_e, _t, method: string, p: string) => {
      if (method === 'PATCH' && p.endsWith('m1')) throw new Error('Gone')
      return {}
    })
    const r = await handleCategoriseMessages(ctx, { messageIds: ['m1', 'm2'], set: ['A'] })
    expect(r.isError).toBe(true)
    expect(body(r)).toMatchObject({
      updated: 1,
      failed: 1,
      results: [{ id: 'm1', ok: false, error: 'Gone' }, { ok: true }]
    })
  })

  it('maps an authentication failure to the sign-in hint', async () => {
    ensureAuthenticated.mockRejectedValue(new Error('Authentication required'))
    const r = await handleCategoriseMessages(ctx, { messageIds: ['m1'], add: ['A'] })
    expect(r.content[0].text).toMatch(/^Authentication required/)
  })

  it('reports any other failure', async () => {
    ensureAuthenticated.mockRejectedValue(new Error('boom'))
    const r = await handleCategoriseMessages(ctx, { messageIds: ['m1'], add: ['A'] })
    expect(r.content[0].text).toBe('Error categorising messages: boom')
  })
})

describe('handleListCategories', () => {
  it('lists the master categories', async () => {
    mockCall.mockResolvedValue({ value: [{ id: 'c1', displayName: 'Evidence', color: 'preset0' }, {}] })
    const r = await handleListCategories(ctx)
    expect(body(r)).toEqual({
      categories: [
        { id: 'c1', displayName: 'Evidence', color: 'preset0' },
        { id: '', displayName: '', color: '' }
      ]
    })
    expect(mockCall).toHaveBeenCalledWith(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/outlook/masterCategories')
  })

  it('copes with an empty answer', async () => {
    mockCall.mockResolvedValue(null)
    expect(body(await handleListCategories(ctx))).toEqual({ categories: [] })
  })

  it('reports a failure', async () => {
    mockCall.mockRejectedValue(new Error('Forbidden'))
    expect((await handleListCategories(ctx)).content[0].text).toBe('Error listing categories: Forbidden')
  })
})

describe('handleCreateCategory', () => {
  it('needs a name', async () => {
    expect((await handleCreateCategory(ctx, { displayName: '  ' })).content[0].text).toBe(
      'A category name is required.'
    )
    expect((await handleCreateCategory(ctx, {})).isError).toBe(true)
  })

  it('creates a category with the given colour', async () => {
    mockCall.mockResolvedValue({ id: 'c9', color: 'preset3' })
    const r = await handleCreateCategory(ctx, { displayName: ' Kind/Finance ', color: 'preset3' })
    expect(body(r)).toEqual({ id: 'c9', displayName: 'Kind/Finance', color: 'preset3' })
    expect(mockCall).toHaveBeenCalledWith(GRAPH_API_ENDPOINT, 'tok', 'POST', 'me/outlook/masterCategories', {
      displayName: 'Kind/Finance',
      color: 'preset3'
    })
  })

  it('defaults the colour to none', async () => {
    mockCall.mockResolvedValue(null)
    expect(body(await handleCreateCategory(ctx, { displayName: 'A' }))).toEqual({
      id: '',
      displayName: 'A',
      color: 'none'
    })
    mockCall.mockResolvedValue({})
    expect(body(await handleCreateCategory(ctx, { displayName: 'A', color: 'preset1' })).color).toBe('preset1')
  })

  it('reports a failure', async () => {
    mockCall.mockRejectedValue(new Error('Conflict'))
    expect((await handleCreateCategory(ctx, { displayName: 'A' })).content[0].text).toBe(
      'Error creating category: Conflict'
    )
  })
})

describe('handleUpdateCategory', () => {
  const MASTER = [
    { id: 'c1', displayName: 'HNR/Sky', color: 'preset0' },
    { id: 'c2', displayName: 'hnr/sky', color: 'preset1' },
    { id: 'c3', displayName: 'HNR/Beacon', color: 'preset2' },
    { id: 'c4', displayName: 'Kind/A' },
    { id: 'c5', displayName: 'kind/a', color: 'none' },
    { displayName: 'No id' },
    { id: 'c6' }
  ]
  const patches = () => mockCall.mock.calls.filter((c) => c[2] !== 'GET')

  beforeEach(() => {
    mockCall.mockImplementation(async (_e, _t, method: string, _p: string, data: any) =>
      method === 'GET' ? { value: MASTER } : { color: data.color }
    )
  })

  it.each([
    [{ displayName: 'A', id: 'c1', color: 'preset1' }, 'Give either displayName or id, not both.'],
    [{ color: 'preset1' }, 'Give the category by displayName or id.'],
    [{ displayName: '  ', color: 'preset1' }, 'Give the category by displayName or id.'],
    [{ id: '', color: 'preset1' }, 'Give the category by displayName or id.'],
    [{ displayName: 'HNR/Sky' }, 'A colour is required: none, or preset0 to preset24.'],
    [{ displayName: 'HNR/Sky', color: 'preset25' }, 'A colour is required: none, or preset0 to preset24.'],
    [{ displayName: 'HNR/Sky', color: 'red' }, 'A colour is required: none, or preset0 to preset24.']
  ])('rejects %j before calling Graph', async (args, message) => {
    const r = await handleUpdateCategory(ctx, args)
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toBe(message)
    expect(ensureAuthenticated).not.toHaveBeenCalled()
  })

  it('changes only the colour of the exactly named category, by the id Graph holds', async () => {
    const r = await handleUpdateCategory(ctx, { displayName: ' HNR/Sky ', color: 'preset7' })
    expect(body(r)).toEqual({
      id: 'c1',
      displayName: 'HNR/Sky',
      color: 'preset7',
      previousColor: 'preset0',
      changed: true
    })
    expect(mockCall).toHaveBeenCalledWith(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/outlook/masterCategories')
    expect(patches()).toEqual([
      [GRAPH_API_ENDPOINT, 'tok', 'PATCH', 'me/outlook/masterCategories/c1', { color: 'preset7' }]
    ])
  })

  it('matches one name without case when there is no exact match', async () => {
    const r = await handleUpdateCategory(ctx, { displayName: 'hnr/BEACON', color: 'none' })
    expect(body(r)).toMatchObject({ id: 'c3', displayName: 'HNR/Beacon', color: 'none', previousColor: 'preset2' })
  })

  it('refuses a name that matches more than one category without case', async () => {
    const r = await handleUpdateCategory(ctx, { displayName: 'HNR/SKY', color: 'preset3' })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toBe(
      'More than one category is named "HNR/SKY" without regard to case; give its exact name or its id.'
    )
    expect(patches()).toEqual([])
  })

  it('finds a category by id and encodes it in the path', async () => {
    MASTER.push({ id: 'a+b=', displayName: 'Odd', color: 'preset4' })
    const r = await handleUpdateCategory(ctx, { id: 'a+b=', color: 'preset5' })
    MASTER.pop()
    expect(body(r)).toMatchObject({ id: 'a+b=', displayName: 'Odd', color: 'preset5', changed: true })
    expect(patches()[0]?.[3]).toBe('me/outlook/masterCategories/a%2Bb%3D')
  })

  it.each([
    [{ displayName: 'HNR/Bouygues', color: 'preset1' }, 'named "HNR/Bouygues"'],
    [{ displayName: 'No id', color: 'preset1' }, 'named "No id"'],
    [{ id: 'c9', color: 'preset1' }, 'with id "c9"']
  ])('refuses an unknown category %j and creates nothing', async (args, named) => {
    const r = await handleUpdateCategory(ctx, args)
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toBe(
      `No category ${named} is in the master category list. Nothing was changed or created.`
    )
    expect(patches()).toEqual([])
  })

  it('treats an empty or malformed list as holding nothing', async () => {
    mockCall.mockResolvedValue(null)
    expect((await handleUpdateCategory(ctx, { id: 'c1', color: 'preset1' })).isError).toBe(true)
    mockCall.mockResolvedValue({ value: 'x' })
    expect((await handleUpdateCategory(ctx, { id: 'c1', color: 'preset1' })).isError).toBe(true)
    expect(patches()).toEqual([])
  })

  it('writes nothing when the colour is already set, a missing colour counting as none', async () => {
    expect(body(await handleUpdateCategory(ctx, { displayName: 'HNR/Sky', color: 'preset0' }))).toEqual({
      id: 'c1',
      displayName: 'HNR/Sky',
      color: 'preset0',
      previousColor: 'preset0',
      changed: false
    })
    expect(body(await handleUpdateCategory(ctx, { displayName: 'Kind/A', color: 'none' }))).toMatchObject({
      id: 'c4',
      previousColor: 'none',
      changed: false
    })
    expect(patches()).toEqual([])
  })

  it('reports a category with no name as Graph returns it, and the requested colour if Graph echoes none', async () => {
    mockCall.mockImplementation(async (_e, _t, method: string) => (method === 'GET' ? { value: MASTER } : null))
    expect(body(await handleUpdateCategory(ctx, { id: 'c6', color: 'preset8' }))).toEqual({
      id: 'c6',
      displayName: '',
      color: 'preset8',
      previousColor: 'none',
      changed: true
    })
  })

  it('reports a failure', async () => {
    mockCall.mockRejectedValue(new Error('Forbidden'))
    expect((await handleUpdateCategory(ctx, { id: 'c1', color: 'preset1' })).content[0].text).toBe(
      'Error updating category: Forbidden'
    )
  })
})
