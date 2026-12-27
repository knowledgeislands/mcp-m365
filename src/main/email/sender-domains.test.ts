/**
 * `m365_email_sender_domains_count`: messages in a folder counted by sender
 * domain. Fixtures only: synthetic senders on reserved domains.
 */
import type { Mock } from 'vitest'
import { GRAPH_API_ENDPOINT } from '../../config/index.js'
import { AUTH_REQUIRED_MESSAGE } from '../../utils/errors.js'
import { callGraphAPIPaginated } from '../graph-client/index.js'
import { resolveFolderPath } from './folder-utils.js'
import { countByDomain, domainOf, handleCountSenderDomains, senderDomainsResultSchema } from './sender-domains.js'

vi.mock('../graph-client/index.js', () => ({ callGraphAPIPaginated: vi.fn() }))
vi.mock('./folder-utils')

const mockPaginated = callGraphAPIPaginated as Mock
const ctx = { graphApiEndpoint: GRAPH_API_ENDPOINT, ensureAuthenticated: vi.fn() }

const from = (address?: string) => (address === undefined ? {} : { from: { emailAddress: { address } } })
const MESSAGES = [
  from('news@Example.com'),
  from('offers@example.com'),
  from('news@example.com'),
  from('a@lists.example.org'),
  from('/O=EXCHANGELABS/OU=EXCHANGE ADMINISTRATIVE GROUP/CN=RECIPIENTS/CN=USER'),
  from()
]

beforeEach(() => {
  mockPaginated.mockReset()
  ctx.ensureAuthenticated.mockReset().mockResolvedValue('tok')
  ;(resolveFolderPath as Mock).mockResolvedValue('me/mailFolders/inbox/messages')
  mockPaginated.mockResolvedValue({ value: MESSAGES })
})

const call = () => mockPaginated.mock.calls[0] as any[]

describe('domainOf', () => {
  it.each([
    ['news@Example.COM', 'example.com'],
    [' a@b@lists.example.org ', 'lists.example.org'],
    ['no-at-sign', '(no domain)'],
    ['trailing@', '(no domain)'],
    [undefined, '(no sender)']
  ])('%s → %s', (address, domain) => {
    expect(domainOf(address)).toBe(domain)
  })
})

describe('countByDomain', () => {
  it('counts messages and distinct senders per domain, most messages first then by name', () => {
    expect(countByDomain(MESSAGES)).toEqual([
      { domain: 'example.com', messages: 3, senders: 2 },
      { domain: '(no domain)', messages: 1, senders: 1 },
      { domain: '(no sender)', messages: 1, senders: 0 },
      { domain: 'lists.example.org', messages: 1, senders: 1 }
    ])
  })
})

describe('handleCountSenderDomains', () => {
  it('reads only the sender, never a body, and counts the folder by domain', async () => {
    const r = await handleCountSenderDomains(ctx, { folder: 'Archive/2026' })
    expect(resolveFolderPath).toHaveBeenCalledWith(GRAPH_API_ENDPOINT, 'tok', 'Archive/2026')
    const [, , method, endpoint, params, max] = call()
    expect([method, endpoint, max]).toEqual(['GET', 'me/mailFolders/inbox/messages', 1000])
    expect(params.$select).toBe('from')
    expect(params.$search).toBeUndefined()
    expect(senderDomainsResultSchema.parse(r.structuredContent)).toMatchObject({
      type: 'sender-domains',
      success: true,
      folder: 'Archive/2026',
      scanned: 6,
      limitReached: false,
      domainCount: 4
    })
    expect(r.structuredContent.domains[0]).toEqual({ domain: 'example.com', messages: 3, senders: 2 })
    expect(r.content[0].text).toContain('Counted 6 messages in Archive/2026 by sender domain (4 domains)')
    expect(r.content[0].text).toContain('3  example.com (2 senders)')
    expect(r.content[0].text).toContain('1  lists.example.org (1 sender)')
    expect(r.content[0].text).not.toContain('news@')
  })

  it('takes a folder id, a filter and a text search, as message search does', async () => {
    await handleCountSenderDomains(ctx, {
      folderId: 'AAMk-folder',
      query: 'unsubscribe',
      unreadOnly: true,
      receivedAfter: '2026-01-01T00:00:00Z'
    })
    const [, , , endpoint, params] = call()
    expect(endpoint).toBe('me/mailFolders/AAMk-folder/messages')
    expect(params.$select).toBe('from')
    expect(params.$search).toContain('unsubscribe')
    expect(params.$search).toContain('isRead:false')
  })

  it('applies a filter alone as $filter', async () => {
    await handleCountSenderDomains(ctx, { hasAttachments: true, count: 40 })
    const [, , , , params, max] = call()
    expect(params.$filter).toBe('hasAttachments eq true')
    expect(params.$top).toBe(40)
    expect(max).toBe(40)
  })

  it('says when the scan stopped at its limit', async () => {
    mockPaginated.mockResolvedValue({ value: MESSAGES.slice(0, 2) })
    const r = await handleCountSenderDomains(ctx, { count: 2 })
    expect(r.structuredContent.limitReached).toBe(true)
    expect(r.content[0].text).toContain('stopped at the limit of 2')
  })

  it('reports an empty folder', async () => {
    mockPaginated.mockResolvedValue({})
    const r = await handleCountSenderDomains(ctx, {})
    expect(r.structuredContent).toMatchObject({ scanned: 0, domainCount: 0, domains: [], folder: 'inbox' })
    expect(r.content[0].text).toBe('No messages found in inbox.')
  })

  it('refuses a bad date or an unsearchable term before reaching Graph', async () => {
    expect((await handleCountSenderDomains(ctx, { receivedAfter: 'soon' })).content[0].text).toMatch(/Invalid date/)
    expect((await handleCountSenderDomains(ctx, { to: '""' })).content[0].text).toMatch(/nothing searchable/)
    expect(mockPaginated).not.toHaveBeenCalled()
  })

  it('asks for sign-in when there is no token', async () => {
    ctx.ensureAuthenticated.mockRejectedValue(new Error('Authentication required'))
    const r = await handleCountSenderDomains(ctx, {})
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toBe(AUTH_REQUIRED_MESSAGE)
  })

  it('reports a Graph failure', async () => {
    mockPaginated.mockRejectedValue(new Error('boom'))
    const r = await handleCountSenderDomains(ctx, {})
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toBe('Error counting sender domains: boom')
  })
})
