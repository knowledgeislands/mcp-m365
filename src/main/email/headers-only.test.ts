/**
 * The headers-only option on message list and search, and the categories every
 * listed message carries. Fixtures only: synthetic messages on reserved domains.
 */
import type { Mock } from 'vitest'
import { EMAIL_HEADER_FIELDS, EMAIL_SELECT_FIELDS, GRAPH_API_ENDPOINT } from '../../config/index.js'
import { callGraphAPIPaginated } from '../graph-client/index.js'
import { resolveFolderPath } from './folder-utils.js'
import { handleListEmails } from './list.js'
import { handleSearchEmails } from './search.js'

vi.mock('../graph-client/index.js', () => ({ callGraphAPIPaginated: vi.fn() }))
vi.mock('./folder-utils')

const mockPaginated = callGraphAPIPaginated as Mock
const ctx = { graphApiEndpoint: GRAPH_API_ENDPOINT, ensureAuthenticated: vi.fn() }

const MESSAGE = {
  id: 'm1',
  subject: 'Settlement terms',
  from: { emailAddress: { name: 'Counsel', address: 'counsel@example.com' } },
  receivedDateTime: '2026-01-15T10:30:00Z',
  isRead: true,
  categories: ['Legal', 'Kind/Contract'],
  bodyPreview: 'Privileged and confidential',
  body: { contentType: 'html', content: '<p>Privileged and confidential</p>' },
  uniqueBody: { contentType: 'html', content: '<p>Privileged</p>' }
}

const selected = (): string[] => String(mockPaginated.mock.calls[0]?.[4]?.$select).split(',')

beforeEach(() => {
  mockPaginated.mockReset()
  ctx.ensureAuthenticated.mockResolvedValue('tok')
  ;(resolveFolderPath as Mock).mockResolvedValue('me/mailFolders/inbox/messages')
  mockPaginated.mockResolvedValue({ value: [{ ...MESSAGE }] })
})

describe('field lists', () => {
  it('selects categories by default and in headers-only mode', () => {
    expect(EMAIL_SELECT_FIELDS.split(',')).toContain('categories')
    expect(EMAIL_HEADER_FIELDS.split(',')).toContain('categories')
  })

  it('keeps every body field out of the headers-only list', () => {
    const fields = EMAIL_HEADER_FIELDS.split(',')
    for (const f of ['bodyPreview', 'body', 'uniqueBody']) expect(fields).not.toContain(f)
  })
})

describe.each([
  ['m365_email_messages_list', (args: any) => handleListEmails(ctx, args)],
  ['m365_email_messages_search', (args: any) => handleSearchEmails(ctx, args)],
  ['m365_email_messages_search with a text term', (args: any) => handleSearchEmails(ctx, { query: 'terms', ...args })]
])('%s', (_tool, run) => {
  it('returns each message with its categories, in the items and the text', async () => {
    const r = await run({})
    expect(r.structuredContent.items[0].categories).toEqual(['Legal', 'Kind/Contract'])
    expect(r.content[0].text).toContain('Categories: Legal, Kind/Contract')
  })

  it('omits the categories line for a message without any', async () => {
    mockPaginated.mockResolvedValue({ value: [{ ...MESSAGE, categories: [] }] })
    expect((await run({})).content[0].text).not.toContain('Categories:')
  })

  it('selects the body preview by default', async () => {
    await run({})
    expect(selected()).toContain('bodyPreview')
  })

  it('headers-only: asks Graph for no body preview or body', async () => {
    await run({ headersOnly: true })
    const fields = selected()
    for (const f of ['bodyPreview', 'body', 'uniqueBody']) expect(fields).not.toContain(f)
    expect(fields).toEqual(expect.arrayContaining(['id', 'subject', 'from', 'receivedDateTime', 'categories']))
  })

  it('headers-only: returns no body preview or body even if Graph sends one', async () => {
    const r = await run({ headersOnly: true })
    const item = r.structuredContent.items[0]
    expect(item).not.toHaveProperty('bodyPreview')
    expect(item).not.toHaveProperty('body')
    expect(item).not.toHaveProperty('uniqueBody')
    expect(item.categories).toEqual(['Legal', 'Kind/Contract'])
    expect(JSON.stringify(r)).not.toContain('Privileged')
  })
})
