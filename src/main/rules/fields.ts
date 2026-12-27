/**
 * The Graph messageRule predicates the rule tools take, turned from tool
 * arguments into Graph's `conditions` and `exceptions` shapes. Pure: no Graph
 * and no I/O. Each builder keeps only the fields the caller gave, so an update
 * changes those fields alone; `setOnly` then drops what would set nothing, for
 * a new rule.
 */

/** Trimmed, non-blank strings from a list. */
const texts = (value: readonly unknown[]): string[] => value.map((v) => String(v).trim()).filter(Boolean)

/** A subject argument: one string, as the tools always took, or a list. */
const subjects = (value: unknown): string[] => texts(Array.isArray(value) ? value : [value])

const addresses = (value: unknown) =>
  String(value)
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean)
    .map((address) => ({ emailAddress: { address } }))

/** The `conditions` fields a create or update call names. */
export const conditionFields = (args: any): Record<string, unknown> => {
  const c: Record<string, unknown> = {}
  if (args.fromAddresses !== undefined) c.fromAddresses = addresses(args.fromAddresses)
  if (args.senderContains !== undefined) c.senderContains = texts(args.senderContains)
  if (args.containsSubject !== undefined) c.subjectContains = subjects(args.containsSubject)
  if (args.headerContains !== undefined) c.headerContains = texts(args.headerContains)
  if (args.hasAttachments !== undefined) c.hasAttachment = args.hasAttachments
  if (args.isMeetingRequest !== undefined) c.isMeetingRequest = args.isMeetingRequest
  if (args.isMeetingResponse !== undefined) c.isMeetingResponse = args.isMeetingResponse
  return c
}

/** The `exceptions` fields an `exceptions` argument names. */
export const exceptionFields = (exceptions: any): Record<string, unknown> => {
  const e: Record<string, unknown> = {}
  if (!exceptions) return e
  if (exceptions.senderContains !== undefined) e.senderContains = texts(exceptions.senderContains)
  if (exceptions.subjectContains !== undefined) e.subjectContains = texts(exceptions.subjectContains)
  if (exceptions.headerContains !== undefined) e.headerContains = texts(exceptions.headerContains)
  if (exceptions.isMeetingRequest !== undefined) e.isMeetingRequest = exceptions.isMeetingRequest
  if (exceptions.isMeetingResponse !== undefined) e.isMeetingResponse = exceptions.isMeetingResponse
  return e
}

/** Only the fields that set something: no empty list and no false flag. */
export const setOnly = (fields: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(fields).filter(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== false && v !== undefined))
  )
