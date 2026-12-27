/**
 * `m365_email_sender_domains_count`: the messages in one folder counted by the
 * domain of their sender, optionally narrowed by the terms message search
 * takes. It asks Graph for the sender alone, never a subject or body, and
 * returns domains with counts rather than addresses.
 */
import { z } from 'zod'
import { MAX_RESULT_COUNT } from '../../config/index.js'
import { AUTH_REQUIRED_MESSAGE } from '../../utils/errors.js'
import { errorText } from '../../utils/results.js'
import { callGraphAPIPaginated, type GraphContext } from '../graph-client/index.js'
import { resolveFolderPath } from './folder-utils.js'
import { buildSearchParams, normalizeDateFilterValue } from './search.js'

/** Messages scanned per Graph page. */
const PAGE_SIZE = 250

const NO_SENDER = '(no sender)'
const NO_DOMAIN = '(no domain)'

/** The lower-cased domain of a sender address: what follows its last `@`. */
export const domainOf = (address: unknown): string => {
  if (typeof address !== 'string') return NO_SENDER
  const trimmed = address.trim().toLowerCase()
  const at = trimmed.lastIndexOf('@')
  return at >= 0 && at < trimmed.length - 1 ? trimmed.slice(at + 1) : NO_DOMAIN
}

export interface DomainCount {
  domain: string
  messages: number
  senders: number
}

/** Messages and distinct sender addresses per domain, most messages first, then by name. */
export const countByDomain = (messages: any[]): DomainCount[] => {
  const byDomain = new Map<string, { messages: number; senders: Set<string> }>()
  for (const message of messages) {
    const address = message?.from?.emailAddress?.address
    const domain = domainOf(address)
    const entry = byDomain.get(domain) ?? { messages: 0, senders: new Set<string>() }
    entry.messages++
    if (typeof address === 'string') entry.senders.add(address.trim().toLowerCase())
    byDomain.set(domain, entry)
  }
  return [...byDomain]
    .map(([domain, e]) => ({ domain, messages: e.messages, senders: e.senders.size }))
    .sort((a, b) => b.messages - a.messages || a.domain.localeCompare(b.domain))
}

/** The `structuredContent` and `outputSchema` of the tool, one schema for both. */
export const senderDomainsResultSchema = z.object({
  type: z.literal('sender-domains'),
  success: z.boolean(),
  folder: z.string(),
  folderId: z.string().optional(),
  scanned: z.number().describe('Messages read'),
  limitReached: z.boolean().describe('The scan stopped at its count limit, so more mail may match'),
  domainCount: z.number(),
  domains: z.array(
    z.object({
      domain: z.string(),
      messages: z.number(),
      senders: z.number().describe('Distinct sender addresses at the domain')
    })
  )
})

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export const handleCountSenderDomains = async (ctx: GraphContext, args: any): Promise<any> => {
  const folder: string = args.folder || 'inbox'
  const folderId: string = args.folderId || ''
  const count = Math.max(1, Math.min(args.count || MAX_RESULT_COUNT, MAX_RESULT_COUNT))
  let params: Record<string, any>
  try {
    params = buildSearchParams(
      { query: args.query || '', from: args.from || '', to: args.to || '', subject: args.subject || '' },
      {
        hasAttachments: args.hasAttachments,
        unreadOnly: args.unreadOnly,
        receivedAfter: normalizeDateFilterValue(args.receivedAfter),
        receivedBefore: normalizeDateFilterValue(args.receivedBefore)
      },
      Math.min(PAGE_SIZE, count),
      'from'
    )
  } catch (error: any) {
    return errorText(`Error counting sender domains: ${error.message}`)
  }

  try {
    const accessToken = await ctx.ensureAuthenticated()
    const endpoint = folderId
      ? `me/mailFolders/${folderId}/messages`
      : await resolveFolderPath(ctx.graphApiEndpoint, accessToken, folder)
    const response = await callGraphAPIPaginated(ctx.graphApiEndpoint, accessToken, 'GET', endpoint, params, count)
    const messages: any[] = Array.isArray(response?.value) ? response.value : []
    const domains = countByDomain(messages)
    const where = folderId ? `folderId:${folderId}` : folder
    const result = {
      type: 'sender-domains' as const,
      success: true,
      folder,
      ...(folderId ? { folderId } : {}),
      scanned: messages.length,
      limitReached: messages.length >= count,
      domainCount: domains.length,
      domains
    }
    const text = messages.length
      ? [
          `Counted ${plural(messages.length, 'message')} in ${where} by sender domain (${plural(domains.length, 'domain')})${result.limitReached ? `; stopped at the limit of ${count}, so more mail may match` : ''}:`,
          '',
          ...domains.map((d) => `${String(d.messages).padStart(6)}  ${d.domain} (${plural(d.senders, 'sender')})`)
        ].join('\n')
      : `No messages found in ${where}.`
    return { content: [{ type: 'text', text }], structuredContent: result }
  } catch (error: any) {
    return errorText(
      error.message === 'Authentication required'
        ? AUTH_REQUIRED_MESSAGE
        : `Error counting sender domains: ${error.message}`
    )
  }
}
