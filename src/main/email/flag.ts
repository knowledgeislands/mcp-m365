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

/** The text-listing marker for a flagged or completed message; unflagged mail carries none. */
export const flagMarker = (message: any): string => {
  const status = flagStatusOf(message)
  if (status === 'flagged') return '[FLAGGED] '
  if (status === 'complete') return '[COMPLETE] '
  return ''
}

/**
 * One raw Graph message in a list or search result. Permissive like the rest of
 * the item, but it names `flag` so the output schema says where the status is.
 */
export const emailItemSchema = z
  .object({
    flag: z
      .object({
        flagStatus: z.string().optional().describe('Graph followupFlagStatus: flagged, complete or notFlagged.')
      })
      .loose()
      .optional()
  })
  .loose()
