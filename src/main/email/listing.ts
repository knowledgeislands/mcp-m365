/**
 * What message list and search share beyond the follow-up flag: the headers-only
 * option, which asks Graph for no body preview or body and drops any that
 * arrives anyway, and the categories line each listed message carries.
 */
import { EMAIL_HEADER_FIELDS, EMAIL_SELECT_FIELDS } from '../../config/index.js'

/** Message fields that carry body text. */
const BODY_FIELDS = ['bodyPreview', 'body', 'uniqueBody'] as const

/** The `$select` list for a listing: headers only, or headers and the body preview. */
export const listingFields = (headersOnly: boolean): string => (headersOnly ? EMAIL_HEADER_FIELDS : EMAIL_SELECT_FIELDS)

/** A message without any body field. */
export const withoutBody = (message: any): any => {
  const out = { ...message }
  for (const field of BODY_FIELDS) delete out[field]
  return out
}

/** The messages as a headers-only listing returns them, or unchanged. */
export const listingItems = (messages: any[], headersOnly: boolean): any[] =>
  headersOnly ? messages.map(withoutBody) : messages

/** The text-listing line naming a message's categories; none when it has none. */
export const categoriesLine = (message: any): string => {
  const categories: unknown[] = Array.isArray(message?.categories) ? message.categories : []
  return categories.length ? `Categories: ${categories.join(', ')}\n` : ''
}
