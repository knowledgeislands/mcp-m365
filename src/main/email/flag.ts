/**
 * A message's follow-up flag, as Graph reports it in `flag.flagStatus`:
 * `flagged`, `complete` or `notFlagged`. The list, search and read tools select
 * `flag` and surface its status so a caller can tell the three apart.
 */
import { z } from 'zod'

/** The flag status Graph sent for a message, or `undefined` when it sent none. */
export const flagStatusOf = (message: any): string | undefined => {
  const status = message?.flag?.flagStatus
  return typeof status === 'string' ? status : undefined
}

/** A flag's due or completed time, `dateTime` as Graph gives it, or `undefined` when unset. */
export const flagTimeOf = (message: any, key: 'dueDateTime' | 'completedDateTime'): string | undefined => {
  const value = message?.flag?.[key]?.dateTime
  return typeof value === 'string' && value ? value : undefined
}

/** The flag as the read tools return it: `flagStatus`, plus `dueDateTime` and `completedDateTime` where set. */
export const flagOf = (message: any): Record<string, unknown> | undefined => {
  const flagStatus = flagStatusOf(message)
  if (!flagStatus) return undefined
  const out: Record<string, unknown> = { flagStatus }
  for (const key of ['dueDateTime', 'completedDateTime'] as const) {
    if (flagTimeOf(message, key)) out[key] = message.flag[key]
  }
  return out
}

/** The text-listing marker for a flagged or completed message; unflagged mail carries none. */
export const flagMarker = (message: any): string => {
  const status = flagStatusOf(message)
  if (status === 'flagged') return '[FLAGGED] '
  if (status === 'complete') return '[COMPLETE] '
  return ''
}

/**
 * One raw Graph message in a list or search result. Permissive like the rest of
 * the item, but it names `flag` and `categories` so the output schema says where they are.
 */
export const emailItemSchema = z
  .object({
    categories: z.array(z.string()).optional().describe('The Outlook categories the message carries.'),
    flag: z
      .object({
        flagStatus: z.string().optional().describe('Graph followupFlagStatus: flagged, complete or notFlagged.'),
        dueDateTime: z.object({ dateTime: z.string(), timeZone: z.string().optional() }).optional(),
        completedDateTime: z.object({ dateTime: z.string(), timeZone: z.string().optional() }).optional()
      })
      .loose()
      .optional()
  })
  .loose()
