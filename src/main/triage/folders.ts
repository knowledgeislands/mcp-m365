/**
 * Folder-name resolution for `move:` targets.
 *
 * Targets are `_TRIAGE`-relative by default, because the overwhelming majority
 * of routing lands in a numbered triage folder and repeating the prefix 280
 * times would be noise. A target escapes the prefix by containing a `/` (an
 * explicit path such as `_ARCHIVE/Success/Partner`) or by being quoted (a
 * well-known mailbox folder such as `"Junk Email"`).
 */
import { type Action, type EmailRecord, THREAD_TARGET } from './types.js'

export const TRIAGE_ROOT = '_TRIAGE'

/** Resolve a `move:` action to a full, slash-delimited mail folder path. */
export const resolveMoveTarget = (action: Action): string => {
  const value = (action.value ?? '').trim()
  if (action.quoted || value.includes('/')) return value
  return `${TRIAGE_ROOT}/${value}`
}

/** Is this the `move:@thread` target? Quoting opts out, so a folder literally named `@thread` stays reachable. */
export const isThreadTarget = (action: Action): boolean =>
  action.kind === 'move' && !action.quoted && (action.value ?? '').trim() === THREAD_TARGET

/**
 * Resolve a `folder:` value to a full, slash-delimited path. A value with a `/`
 * is a full mailbox path (`folder:"D12/04 Decide"`); a bare name is a `_TRIAGE`
 * subfolder (`folder:"981 Delete"`), as it always was. Quoting only carries
 * spaces here: unlike a `move:` target, a quoted bare name stays in `_TRIAGE`.
 */
export const resolveFolderTerm = (value: string): string => {
  const trimmed = value.trim()
  return trimmed.includes('/') ? trimmed : `${TRIAGE_ROOT}/${trimmed}`
}

/** Is this full path inside `_TRIAGE`? */
export const isTriagePath = (path: string): boolean => path.toLowerCase().startsWith(`${TRIAGE_ROOT.toLowerCase()}/`)

/** Actions the engine allows on mail read from a folder outside `_TRIAGE`: `move:`, plus the ones with no effect. */
const ALLOWED_OUTSIDE_TRIAGE: ReadonlySet<Action['kind']> = new Set(['move', 'suggest', 'hold'])

/** The actions a rule may not take on mail outside `_TRIAGE`: anything that is not a move. */
export const actionsRefusedOutsideTriage = (actions: readonly Action[]): Action[] =>
  actions.filter((action) => !ALLOWED_OUTSIDE_TRIAGE.has(action.kind))

/**
 * The engine guard for the aged pass over a folder outside `_TRIAGE`, whatever
 * the rule says: never unread or flagged mail, and only `move:`, so nothing is
 * deleted, marked, tagged or untagged and every category stays. Returns why a
 * message is refused, or null when it may be acted on. Mail inside `_TRIAGE`,
 * and mail with no folder (the inbound pass), is not guarded here.
 */
export const outsideTriageRefusal = (record: EmailRecord, actions: readonly Action[]): string | null => {
  const folder = record.folder ?? ''
  if (!folder.includes('/') || isTriagePath(folder)) return null
  if (record.isRead !== true) return 'unread mail outside _TRIAGE is never acted on'
  if (record.flag === 'flagged') return 'flagged mail outside _TRIAGE is never acted on'
  const refused = actionsRefusedOutsideTriage(actions)
  if (refused.length > 0)
    return `only move: is allowed outside _TRIAGE, not ${refused.map((action) => action.kind).join(', ')}`
  return null
}
