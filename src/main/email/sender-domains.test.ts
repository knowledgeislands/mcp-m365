/**
 * `m365_email_sender_domains_count`: messages in a folder counted by sender
 * domain. Fixtures only: synthetic senders on reserved domains.
 */
import type { Mock } from 'vitest'
import { GRAPH_API_ENDPOINT } from '../../config/index.js'
import { AUTH_REQUIRED_MESSAGE } from '../../utils/errors.js'
import { callGraphAPIPaginated } from '../graph-client/index.js'
import { resolveFolderPath } from './folder-utils.js'
import {
  countByDomain,
  domainOf,
  handleCountSenderDomains,
  hasMatchingHeader,
  senderDomainsResultSchema
} from './sender-domains.js'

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

describe('handleCountSenderDomains: headerContains', () => {
  const SECRET = {
    subject: 'SECRET-SUBJECT settlement',
    bodyPreview: 'SECRET-PREVIEW privileged',
    body: { contentType: 'text', content: 'SECRET-BODY' },
    uniqueBody: { contentType: 'text', content: 'SECRET-UNIQUE' }
  }
  const header = (name: string, value: string) => ({ name, value })
  const msg = (address: string, headers?: Array<{ name: string; value: string }>) => ({
    ...SECRET,
    from: { emailAddress: { name: 'SECRET-NAME', address } },
    receivedDateTime: '2026-12-01T09:00:00Z',
    ...(headers ? { internetMessageHeaders: headers } : {})
  })
  const BULK = [
    msg('news@example.com', [
      header('List-Unsubscribe', '<mailto:SECRET-UNSUB@example.com>'),
      header('X-Secret', 'SECRET-HEADER-VALUE')
    ]),
    msg('offers@example.com', [header('list-unsubscribe-post', 'List-Unsubscribe=One-Click SECRET-POST')]),
    msg('person@example.com', [header('Received', 'from SECRET-RELAY.example.net')]),
    msg('a@example.org', [header('X-Mailer', 'SECRET-MAILER')]),
    msg('b@example.org'),
    msg('c@example.org', [header('X-Campaign', 'id=list-unsubscribe-SECRET')])
  ]

  beforeEach(() => {
    mockPaginated.mockResolvedValue({ value: BULK })
  })

  it('selects only from, receivedDateTime and internetMessageHeaders, a page of 100 at a time', async () => {
    await handleCountSenderDomains(ctx, { headerContains: ['List-Unsubscribe'], receivedAfter: '2026-11-01T00:00:00Z' })
    const [, , method, , params, max] = call()
    expect(method).toBe('GET')
    expect(params.$select).toBe('from,receivedDateTime,internetMessageHeaders')
    expect(params.$filter).toBe('receivedDateTime ge 2026-11-01T00:00:00Z')
    expect(params.$top).toBe(100)
    expect(max).toBe(1000)
  })

  it('counts, per domain, messages with and without a header naming or holding the text, case-insensitively', async () => {
    const r = await handleCountSenderDomains(ctx, { headerContains: [' list-unsubscribe ', ''] })
    expect(senderDomainsResultSchema.parse(r.structuredContent)).toMatchObject({
      scanned: 6,
      withHeader: 3,
      withoutHeader: 3,
      domains: [
        { domain: 'example.com', messages: 3, senders: 3, withHeader: 2, withoutHeader: 1 },
        { domain: 'example.org', messages: 3, senders: 3, withHeader: 1, withoutHeader: 2 }
      ]
    })
    expect(r.content[0].text).toContain('3  example.com (3 senders; 2 with a matching header, 1 without)')
    expect(r.content[0].text).toContain('3 with a matching header, 3 without')
  })

  it('matches any of several strings', async () => {
    const r = await handleCountSenderDomains(ctx, { headerContains: ['X-Mailer', 'list-unsubscribe-post'] })
    expect(r.structuredContent.domains).toEqual([
      { domain: 'example.com', messages: 3, senders: 3, withHeader: 1, withoutHeader: 2 },
      { domain: 'example.org', messages: 3, senders: 3, withHeader: 1, withoutHeader: 2 }
    ])
  })

  it('returns no subject, body, preview, sender name or header value', async () => {
    const r = await handleCountSenderDomains(ctx, { headerContains: ['List-Unsubscribe'] })
    const out = JSON.stringify(r)
    expect(out).not.toMatch(/SECRET/)
    expect(out).not.toContain('internetMessageHeaders')
    expect(out).not.toContain('news@')
  })

  it('treats a list with nothing left once trimmed as no header test', async () => {
    const r = await handleCountSenderDomains(ctx, { headerContains: [' '] })
    expect(call()[4].$select).toBe('from')
    expect(r.structuredContent).not.toHaveProperty('withHeader')
    expect(r.structuredContent.domains[0]).not.toHaveProperty('withHeader')
  })

  it('leaves the header counts out without headerContains', async () => {
    const r = await handleCountSenderDomains(ctx, {})
    expect(call()[4].$select).toBe('from')
    expect(r.content[0].text).not.toContain('matching header')
  })
})

describe('hasMatchingHeader', () => {
  it('tolerates a header without a name or value, and a message without headers', () => {
    expect(hasMatchingHeader({ internetMessageHeaders: [{ value: 'List-Unsubscribe' }] }, ['list-unsubscribe'])).toBe(
      true
    )
    expect(hasMatchingHeader({ internetMessageHeaders: [{ name: 'List-Unsubscribe' }] }, ['list-unsubscribe'])).toBe(
      true
    )
    expect(hasMatchingHeader({ internetMessageHeaders: [null] }, [': '])).toBe(true)
    expect(hasMatchingHeader({}, ['list-unsubscribe'])).toBe(false)
  })

  it('matches across a header name and its value', () => {
    expect(
      hasMatchingHeader({ internetMessageHeaders: [{ name: 'Precedence', value: 'bulk' }] }, ['precedence: bulk'])
    ).toBe(true)
  })
})
