import { EventEmitter } from 'node:events'
import https from 'node:https'
import type { Mock } from 'vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GRAPH_API_ENDPOINT } from '../../config/index.js'
import {
  assertGraphUrl,
  callGraphAPI,
  callGraphAPIDownload,
  callGraphAPIPaginated,
  MAX_MAILBOX_CONCURRENCY,
  MAX_THROTTLE_RETRIES,
  parseRetryAfter
} from './index.js'

vi.mock('node:https', () => ({
  default: { request: vi.fn() }
}))

// Build a fake (req, res) pair for one https.request call. The caller can
// drive the response via the returned handle.
const mockHttpsOnce = (opts: {
  statusCode: number
  body?: string
  headers?: Record<string, string>
  emitNetworkError?: Error
}): { reqWritten: string[] } => {
  const reqWritten: string[] = []

  const res = new EventEmitter() as EventEmitter & { statusCode: number; headers: Record<string, string> }
  res.statusCode = opts.statusCode
  res.headers = opts.headers ?? {}

  const req = new EventEmitter() as EventEmitter & { write: (data: string) => void; end: () => void }
  req.write = (data: string) => {
    reqWritten.push(data)
  }
  req.end = () => {
    if (opts.emitNetworkError) {
      // Allow caller to assert error path
      setImmediate(() => req.emit('error', opts.emitNetworkError))
      return
    }
    // Hand off to the response listener that was registered on construction
    setImmediate(() => {
      if (opts.body !== undefined) {
        res.emit('data', opts.body)
      }
      res.emit('end')
    })
  }

  ;(https.request as unknown as Mock).mockImplementationOnce(
    (_url: string, _options: object, callback: (r: typeof res) => void) => {
      callback(res)
      return req
    }
  )

  return { reqWritten }
}

describe('assertGraphUrl', () => {
  it('accepts an https Graph URL', () => {
    expect(() =>
      assertGraphUrl(GRAPH_API_ENDPOINT, 'https://graph.microsoft.com/v1.0/me/messages?$skip=1')
    ).not.toThrow()
  })

  it('rejects a non-Graph host', () => {
    expect(() => assertGraphUrl(GRAPH_API_ENDPOINT, 'https://evil.example.com/v1.0/me')).toThrow(/non-Graph URL/)
  })

  it('rejects a non-https scheme', () => {
    expect(() => assertGraphUrl(GRAPH_API_ENDPOINT, 'http://graph.microsoft.com/v1.0/me')).toThrow(/non-Graph URL/)
  })

  it('rejects a malformed URL', () => {
    expect(() => assertGraphUrl(GRAPH_API_ENDPOINT, 'not a url')).toThrow(/malformed URL/)
  })
})

describe('callGraphAPI', () => {
  beforeEach(() => {
    ;(https.request as unknown as Mock).mockReset()
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('resolves with parsed JSON on 2xx', async () => {
    mockHttpsOnce({ statusCode: 200, body: JSON.stringify({ ok: true }) })
    await expect(callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')).resolves.toEqual({ ok: true })
  })

  it('treats an empty 2xx body as {}', async () => {
    mockHttpsOnce({ statusCode: 204, body: '' })
    await expect(callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'POST', 'me/messages', {})).resolves.toEqual({})
  })

  it('rejects with UNAUTHORIZED on 401', async () => {
    mockHttpsOnce({ statusCode: 401, body: '' })
    await expect(callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')).rejects.toThrow('UNAUTHORIZED')
  })

  it('rejects with status + body on other errors', async () => {
    mockHttpsOnce({ statusCode: 500, body: 'server boom' })
    await expect(callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')).rejects.toThrow(/500.*server boom/)
  })

  it('rejects with a parse error on malformed 2xx JSON', async () => {
    mockHttpsOnce({ statusCode: 200, body: 'not-json' })
    await expect(callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')).rejects.toThrow(
      /Error parsing API response/
    )
  })

  it('uses a full URL directly when path starts with https:// and is host-pinned to Graph', async () => {
    mockHttpsOnce({ statusCode: 200, body: '{}' })
    await callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'https://graph.microsoft.com/v1.0/me/messages?$skip=10')
    const url = (https.request as unknown as Mock).mock.calls[0][0] as string
    expect(url).toBe('https://graph.microsoft.com/v1.0/me/messages?$skip=10')
  })

  it('rejects a full URL pointing at a non-Graph host before attaching the Bearer token (SSRF, §13.5)', async () => {
    await expect(
      callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'https://evil.example.com/v1.0/me/messages')
    ).rejects.toThrow(/non-Graph URL/)
    // The token must never have been sent: no request should have been made.
    expect((https.request as unknown as Mock).mock.calls).toHaveLength(0)
  })

  it('rejects a full http:// (non-TLS) Graph URL before sending the token', async () => {
    await expect(
      callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'http://graph.microsoft.com/v1.0/me/messages')
    ).rejects.toThrow(/non-Graph URL/)
    expect((https.request as unknown as Mock).mock.calls).toHaveLength(0)
  })

  it('builds query string from queryParams (with $filter encoded last)', async () => {
    mockHttpsOnce({ statusCode: 200, body: '{}' })
    await callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages', null, { $top: 5, $filter: 'isRead eq false' })
    const url = (https.request as unknown as Mock).mock.calls[0][0] as string
    // Standard params go through URLSearchParams (so `$` is %-encoded), but
    // $filter is appended raw with the value URI-encoded — that's the
    // contract this helper preserves.
    expect(url).toContain('%24top=5')
    expect(url).toContain('$filter=isRead%20eq%20false')
  })

  it('builds a query string from non-filter params only', async () => {
    mockHttpsOnce({ statusCode: 200, body: '{}' })
    await callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages', null, {
      $top: 5,
      $orderby: 'receivedDateTime desc'
    })
    const url = (https.request as unknown as Mock).mock.calls[0][0] as string
    expect(url).toContain('%24top=5')
    expect(url).not.toContain('$filter')
  })

  it('builds a query string from $filter alone (no other params)', async () => {
    mockHttpsOnce({ statusCode: 200, body: '{}' })
    await callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages', null, { $filter: 'isRead eq false' })
    const url = (https.request as unknown as Mock).mock.calls[0][0] as string
    expect(url).toContain('?$filter=isRead%20eq%20false')
    expect(url).not.toContain('&')
  })

  it('writes a JSON-stringified body for POST', async () => {
    const handle = mockHttpsOnce({ statusCode: 200, body: '{}' })
    await callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'POST', 'me/messages', { subject: 'Hi' })
    expect(handle.reqWritten).toEqual([JSON.stringify({ subject: 'Hi' })])
  })

  it('writes a raw string body unchanged for POST', async () => {
    const handle = mockHttpsOnce({ statusCode: 200, body: '{}' })
    await callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'POST', 'me/messages', '{"raw":true}')
    expect(handle.reqWritten).toEqual(['{"raw":true}'])
  })

  it('does not write a body for GET even when data is supplied', async () => {
    const handle = mockHttpsOnce({ statusCode: 200, body: '{}' })
    await callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages', { ignored: true })
    expect(handle.reqWritten).toEqual([])
  })

  it('rejects on a network error', async () => {
    mockHttpsOnce({ statusCode: 0, emitNetworkError: new Error('connect ECONNREFUSED') })
    await expect(callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')).rejects.toThrow(
      /Network error.*ECONNREFUSED/
    )
  })

  it('redacts a Graph error response for attachment calls', async () => {
    mockHttpsOnce({ statusCode: 500, body: 'secret attachment data' })
    await expect(
      callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages/m1/attachments', null, {}, { redactErrorBody: true })
    ).rejects.toThrow('API call failed with status 500')
    mockHttpsOnce({ statusCode: 500, body: 'secret attachment data' })
    await expect(
      callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages/m1/attachments', null, {}, { redactErrorBody: true })
    ).rejects.not.toThrow('secret attachment data')
  })

  it('does not echo malformed attachment JSON in a parse error', async () => {
    mockHttpsOnce({ statusCode: 200, body: 'private attachment content' })
    await expect(
      callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages/m1/attachments', null, {}, { redactErrorBody: true })
    ).rejects.toThrow('Invalid Graph attachment response.')
  })

  it('stops an attachment response before reading a declared oversized body', async () => {
    const response = new EventEmitter() as EventEmitter & {
      statusCode: number
      headers: Record<string, string>
      destroy: Mock
    }
    response.statusCode = 200
    response.headers = { 'content-length': '11' }
    response.destroy = vi.fn()
    const request = new EventEmitter() as EventEmitter & { end: () => void }
    request.end = () => {}
    ;(https.request as unknown as Mock).mockImplementationOnce(
      (_url: string, _options: object, callback: (r: typeof response) => void) => {
        callback(response)
        return request
      }
    )
    await expect(
      callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages/m1/attachments', null, {}, { maxResponseBytes: 10 })
    ).rejects.toThrow('response byte limit')
    expect(response.destroy).toHaveBeenCalledOnce()
  })

  it('aborts streaming as soon as an attachment response crosses its byte ceiling', async () => {
    const response = new EventEmitter() as EventEmitter & {
      statusCode: number
      headers: Record<string, string>
      destroy: Mock
    }
    response.statusCode = 200
    response.headers = {}
    response.destroy = vi.fn()
    const request = new EventEmitter() as EventEmitter & { end: () => void }
    request.end = () =>
      setImmediate(() => {
        response.emit('data', Buffer.from('12345'))
        response.emit('data', Buffer.from('678901'))
      })
    ;(https.request as unknown as Mock).mockImplementationOnce(
      (_url: string, _options: object, callback: (r: typeof response) => void) => {
        callback(response)
        return request
      }
    )
    await expect(
      callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages/m1/attachments', null, {}, { maxResponseBytes: 10 })
    ).rejects.toThrow('response byte limit')
    expect(response.destroy).toHaveBeenCalledOnce()
  })
})

describe('parseRetryAfter', () => {
  const now = Date.parse('2026-12-03T00:00:00Z')

  it('reads delta-seconds as milliseconds', () => {
    expect(parseRetryAfter('7', now)).toBe(7000)
    expect(parseRetryAfter(' 0 ', now)).toBe(0)
  })

  it('reads an HTTP date as the time left until it, never below zero', () => {
    expect(parseRetryAfter('Thu, 03 Dec 2026 00:00:05 GMT', now)).toBe(5000)
    expect(parseRetryAfter('Wed, 02 Dec 2026 23:59:00 GMT', now)).toBe(0)
  })

  it('returns null for a missing or unreadable header', () => {
    expect(parseRetryAfter(undefined, now)).toBeNull()
    expect(parseRetryAfter('soon', now)).toBeNull()
    expect(parseRetryAfter('-3', now)).toBeNull()
  })

  it('defaults to the current time', () => {
    expect(parseRetryAfter(new Date(Date.now() + 60_000).toUTCString())).toBeGreaterThan(50_000)
  })
})

describe('callGraphAPI throttling (429 and 503)', () => {
  let waits: number[]

  beforeEach(() => {
    ;(https.request as unknown as Mock).mockReset()
    waits = []
    // Record each wait and run it at once, so the tests never sleep.
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms: number) => {
      waits.push(ms)
      fn()
      return 0
    }) as unknown as typeof setTimeout)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('waits out Retry-After on a 429 and resolves with the retry', async () => {
    mockHttpsOnce({ statusCode: 429, body: 'slow down', headers: { 'retry-after': '2' } })
    mockHttpsOnce({ statusCode: 200, body: JSON.stringify({ ok: true }) })
    await expect(callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages/m1')).resolves.toEqual({ ok: true })
    expect(waits).toEqual([2000])
    expect(https.request).toHaveBeenCalledTimes(2)
  })

  it('backs off 1s then 2s on a 503 with no Retry-After', async () => {
    mockHttpsOnce({ statusCode: 503, body: '' })
    mockHttpsOnce({ statusCode: 503, body: '' })
    mockHttpsOnce({ statusCode: 200, body: '{}' })
    await expect(callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')).resolves.toEqual({})
    expect(waits).toEqual([1000, 2000])
  })

  it('sends a write body again on each retry', async () => {
    const first = mockHttpsOnce({ statusCode: 429, body: '', headers: { 'retry-after': '1' } })
    const second = mockHttpsOnce({ statusCode: 201, body: '{"id":"m2"}' })
    await expect(
      callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'POST', 'me/messages/m1/move', { destinationId: 'f1' })
    ).resolves.toEqual({ id: 'm2' })
    expect(first.reqWritten).toEqual(['{"destinationId":"f1"}'])
    expect(second.reqWritten).toEqual(['{"destinationId":"f1"}'])
  })

  it('gives up after MAX_THROTTLE_RETRIES retries with the throttle error', async () => {
    for (let i = 0; i <= MAX_THROTTLE_RETRIES; i++) {
      mockHttpsOnce({ statusCode: 429, body: 'throttled', headers: { 'retry-after': '0' } })
    }
    await expect(callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')).rejects.toThrow(
      'API call failed with status 429: throttled'
    )
    expect(https.request).toHaveBeenCalledTimes(MAX_THROTTLE_RETRIES + 1)
    expect(waits).toEqual([0, 0, 0])
  })

  it('fails at once, without waiting, when Retry-After is longer than the cap', async () => {
    mockHttpsOnce({ statusCode: 429, body: '', headers: { 'retry-after': '120' } })
    await expect(callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')).rejects.toThrow(/status 429/)
    expect(https.request).toHaveBeenCalledTimes(1)
    expect(waits).toEqual([])
  })

  it('keeps a redacted attachment call redacted when it gives up', async () => {
    mockHttpsOnce({ statusCode: 503, body: 'secret', headers: { 'retry-after': '99' } })
    await expect(
      callGraphAPI(
        GRAPH_API_ENDPOINT,
        'tok',
        'GET',
        'me/messages/m1/attachments/a1',
        null,
        {},
        { redactErrorBody: true }
      )
    ).rejects.toThrow(/^API call failed with status 503$/)
  })

  it('does not retry other failures', async () => {
    mockHttpsOnce({ statusCode: 500, body: 'boom' })
    await expect(callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')).rejects.toThrow(/500/)
    expect(https.request).toHaveBeenCalledTimes(1)
    expect(waits).toEqual([])
  })
})

describe('the shared per-mailbox request limit', () => {
  let inFlight: number
  let peak: number

  beforeEach(() => {
    ;(https.request as unknown as Mock).mockReset()
    inFlight = 0
    peak = 0
    // Each request stays in flight for a few ticks, so overlapping callers are visible.
    ;(https.request as unknown as Mock).mockImplementation(
      (_url: string, _options: object, callback: (r: unknown) => void) => {
        const res = new EventEmitter() as EventEmitter & { statusCode: number; headers: object }
        res.statusCode = 200
        res.headers = {}
        const req = new EventEmitter() as EventEmitter & { write: () => void; end: () => void }
        req.write = () => undefined
        req.end = () => {
          inFlight++
          peak = Math.max(peak, inFlight)
          callback(res)
          setImmediate(() =>
            setImmediate(() => {
              inFlight--
              res.emit('data', '{}')
              res.emit('end')
            })
          )
        }
        return req
      }
    )
  })

  it('names Graph limit of 4', () => {
    expect(MAX_MAILBOX_CONCURRENCY).toBe(4)
  })

  it('keeps one operation to 4 requests at once', async () => {
    await Promise.all(
      Array.from({ length: 12 }, (_, i) => callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', `me/messages/m${i}`))
    )
    expect(https.request).toHaveBeenCalledTimes(12)
    expect(peak).toBe(4)
  })

  it('keeps two operations running together to 4 between them', async () => {
    const operation = (tag: string) =>
      Promise.all(Array.from({ length: 8 }, (_, i) => callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', `me/${tag}/${i}`)))
    await Promise.all([operation('messages'), operation('mailFolders')])
    expect(https.request).toHaveBeenCalledTimes(16)
    expect(peak).toBe(4)
  })

  it('frees the slot when a request fails', async () => {
    ;(https.request as unknown as Mock).mockReset()
    for (let i = 0; i < 5; i++) mockHttpsOnce({ statusCode: 500, body: 'x' })
    const failures = await Promise.allSettled(
      Array.from({ length: 5 }, () => callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages'))
    )
    expect(failures.every((f) => f.status === 'rejected')).toBe(true)
    mockHttpsOnce({ statusCode: 200, body: '{"ok":true}' })
    await expect(callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')).resolves.toEqual({ ok: true })
  })

  it('does not hold a slot through a throttle wait', async () => {
    ;(https.request as unknown as Mock).mockReset()
    const waits: number[] = []
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms: number) => {
      waits.push(ms)
      fn()
      return 0
    }) as unknown as typeof setTimeout)
    for (let i = 0; i < 4; i++) mockHttpsOnce({ statusCode: 429, body: '', headers: { 'retry-after': '1' } })
    for (let i = 0; i < 4; i++) mockHttpsOnce({ statusCode: 200, body: '{}' })
    await Promise.all(Array.from({ length: 4 }, () => callGraphAPI(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')))
    expect(waits).toEqual([1000, 1000, 1000, 1000])
    vi.restoreAllMocks()
  })
})

describe('callGraphAPIPaginated', () => {
  beforeEach(() => {
    ;(https.request as unknown as Mock).mockReset()
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('throws when method is not GET', async () => {
    await expect(callGraphAPIPaginated(GRAPH_API_ENDPOINT, 'tok', 'POST', 'me/messages')).rejects.toThrow(
      /only supports GET/
    )
  })

  it('returns a single page when no nextLink', async () => {
    mockHttpsOnce({ statusCode: 200, body: JSON.stringify({ value: [{ id: '1' }, { id: '2' }] }) })
    const r = await callGraphAPIPaginated<{ id: string }>(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')
    expect((r.value ?? []).map((v) => v.id)).toEqual(['1', '2'])
    expect(r['@odata.count']).toBe(2)
  })

  it('tolerates a page that omits the value array', async () => {
    mockHttpsOnce({ statusCode: 200, body: JSON.stringify({ '@odata.context': 'x' }) })
    const r = await callGraphAPIPaginated(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')
    expect(r.value).toEqual([])
    expect(r['@odata.count']).toBe(0)
  })

  it('follows nextLink across multiple pages', async () => {
    mockHttpsOnce({
      statusCode: 200,
      body: JSON.stringify({
        value: [{ id: '1' }],
        '@odata.nextLink': 'https://graph.microsoft.com/v1.0/me/messages?$skip=1'
      })
    })
    mockHttpsOnce({ statusCode: 200, body: JSON.stringify({ value: [{ id: '2' }] }) })
    const r = await callGraphAPIPaginated<{ id: string }>(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')
    expect((r.value ?? []).map((v) => v.id)).toEqual(['1', '2'])
  })

  it('rejects when a page returns an @odata.nextLink pointing at a non-Graph host (SSRF, §13.5)', async () => {
    // A forged/tampered nextLink must not cause the Bearer token to be sent to
    // an attacker-controlled origin on the next iteration.
    mockHttpsOnce({
      statusCode: 200,
      body: JSON.stringify({ value: [{ id: '1' }], '@odata.nextLink': 'https://attacker.example.com/steal' })
    })
    await expect(callGraphAPIPaginated(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')).rejects.toThrow(
      /non-Graph URL/
    )
    // Only the first (relative-path) request was made; the malicious nextLink was never fetched.
    expect((https.request as unknown as Mock).mock.calls).toHaveLength(1)
  })

  it('truncates to maxCount when supplied', async () => {
    mockHttpsOnce({
      statusCode: 200,
      body: JSON.stringify({ value: [{ id: '1' }, { id: '2' }, { id: '3' }] })
    })
    const r = await callGraphAPIPaginated<{ id: string }>(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages', {}, 2)
    expect(r.value ?? []).toHaveLength(2)
  })

  it('preserves @odata.count from the last page that included it', async () => {
    mockHttpsOnce({
      statusCode: 200,
      body: JSON.stringify({
        value: [{ id: '1' }],
        '@odata.count': 17,
        '@odata.nextLink': 'https://graph.microsoft.com/v1.0/me/messages?$skip=1'
      })
    })
    mockHttpsOnce({ statusCode: 200, body: JSON.stringify({ value: [{ id: '2' }] }) })
    const r = await callGraphAPIPaginated<{ id: string }>(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')
    expect(r['@odata.count']).toBe(17)
  })

  it('propagates errors thrown by the underlying request', async () => {
    mockHttpsOnce({ statusCode: 500, body: 'fail' })
    await expect(callGraphAPIPaginated(GRAPH_API_ENDPOINT, 'tok', 'GET', 'me/messages')).rejects.toThrow(/500/)
  })
})

describe('callGraphAPIDownload', () => {
  beforeEach(() => {
    ;(https.request as unknown as Mock).mockReset()
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('resolves to the Location header on 302', async () => {
    mockHttpsOnce({ statusCode: 302, headers: { location: 'https://blob.example.com/abc' } })
    await expect(callGraphAPIDownload(GRAPH_API_ENDPOINT, 'tok', 'me/drive/items/X/content')).resolves.toBe(
      'https://blob.example.com/abc'
    )
  })

  it('resolves to @microsoft.graph.downloadUrl on 200 JSON', async () => {
    mockHttpsOnce({
      statusCode: 200,
      body: JSON.stringify({ '@microsoft.graph.downloadUrl': 'https://blob.example.com/x' })
    })
    await expect(callGraphAPIDownload(GRAPH_API_ENDPOINT, 'tok', 'me/drive/items/X')).resolves.toBe(
      'https://blob.example.com/x'
    )
  })

  it('rejects when 200 JSON has no download URL', async () => {
    mockHttpsOnce({ statusCode: 200, body: JSON.stringify({ id: 'X' }) })
    await expect(callGraphAPIDownload(GRAPH_API_ENDPOINT, 'tok', 'me/drive/items/X')).rejects.toThrow(/No download URL/)
  })

  it('rejects on malformed 2xx JSON', async () => {
    mockHttpsOnce({ statusCode: 200, body: 'not-json' })
    await expect(callGraphAPIDownload(GRAPH_API_ENDPOINT, 'tok', 'me/drive/items/X')).rejects.toThrow(
      /Error parsing download response/
    )
  })

  it('rejects with UNAUTHORIZED on 401', async () => {
    mockHttpsOnce({ statusCode: 401, body: '' })
    await expect(callGraphAPIDownload(GRAPH_API_ENDPOINT, 'tok', 'me/drive/items/X')).rejects.toThrow('UNAUTHORIZED')
  })

  it('rejects with status + body on other errors', async () => {
    mockHttpsOnce({ statusCode: 404, body: 'not-found' })
    await expect(callGraphAPIDownload(GRAPH_API_ENDPOINT, 'tok', 'me/drive/items/X')).rejects.toThrow(/404.*not-found/)
  })

  it('rejects on network error', async () => {
    mockHttpsOnce({ statusCode: 0, emitNetworkError: new Error('ETIMEDOUT') })
    await expect(callGraphAPIDownload(GRAPH_API_ENDPOINT, 'tok', 'me/drive/items/X')).rejects.toThrow(
      /Network error.*ETIMEDOUT/
    )
  })

  it('accepts a full https Graph URL and uses it directly', async () => {
    mockHttpsOnce({ statusCode: 302, headers: { location: 'https://blob.example.com/abc' } })
    const fullUrl = 'https://graph.microsoft.com/v1.0/me/drive/items/X/content'
    await expect(callGraphAPIDownload(GRAPH_API_ENDPOINT, 'tok', fullUrl)).resolves.toBe('https://blob.example.com/abc')
    const usedUrl = (https.request as unknown as Mock).mock.calls[0][0] as string
    expect(usedUrl).toBe(fullUrl)
  })

  it('rejects a full URL pointing at a non-Graph host before sending the token (SSRF, §13.5)', async () => {
    await expect(callGraphAPIDownload(GRAPH_API_ENDPOINT, 'tok', 'https://evil.example.com/steal')).rejects.toThrow(
      /non-Graph URL/
    )
    expect((https.request as unknown as Mock).mock.calls).toHaveLength(0)
  })
})
