/**
 * `m365_email_messages_move`: move messages into a folder. Every message is
 * checked against the protected list before any moves, all or nothing; the
 * moves then run at most four at a time, Graph's limit per mailbox, each
 * through the Graph client's throttle retry, and the result reports every
 * message with the new id Graph gives it.
 */

import { AUTH_REQUIRED_MESSAGE } from '../../utils/errors.js'
import { mapLimit } from '../../utils/map-limit.js'
import { errorText } from '../../utils/results.js'
import { callGraphAPI, type GraphContext } from '../graph-client/index.js'
import { guardWrite } from '../protected/index.js'
import { getFolderIdByName } from './folder-utils.js'

/** Moves in flight at once: Graph allows four concurrent requests per mailbox. */
const MOVE_CONCURRENCY = 4

/** The most messages one call moves; a larger set is moved in several calls. */
export const MAX_MOVE_MESSAGES = 200

/** The ids a call names: a comma-separated string or a list, trimmed, blanks and repeats dropped. */
const idList = (value: unknown): string[] => {
  const raw = Array.isArray(value) ? value.map(String) : String(value).split(',')
  return [...new Set(raw.map((id) => id.trim()).filter(Boolean))]
}

export const handleMoveEmails = async (ctx: GraphContext, args: any): Promise<any> => {
  const emailIds = (Array.isArray(args.emailIds) ? args.emailIds.length > 0 && args.emailIds : args.emailIds) || ''
  const targetFolder = args.targetFolder || ''
  const sourceFolder = args.sourceFolder || ''
  const moveContext = { emailIds, targetFolder, sourceFolder }

  if (!emailIds) {
    return errorText('Email IDs are required. Please provide a comma-separated list of email IDs to move.')
  }

  if (!targetFolder) {
    return errorText('Target folder name is required.')
  }

  const ids = idList(emailIds)
  if (ids.length > MAX_MOVE_MESSAGES) {
    return errorText(
      `${ids.length} messages given; a call moves at most ${MAX_MOVE_MESSAGES} messages. Move them in batches of up to ${MAX_MOVE_MESSAGES}.`
    )
  }

  try {
    const accessToken = await ctx.ensureAuthenticated()

    if (ids.length === 0) {
      return errorText('No valid email IDs provided.')
    }

    const result = await moveEmailsToFolder(ctx, accessToken, ids, targetFolder, sourceFolder)

    if (result.refused) return result.refused
    if (!result.success) {
      return errorText(result.message)
    }

    return {
      content: [{ type: 'text', text: result.message }]
    }
  } catch (error: any) {
    if (error.message === 'Authentication required') {
      return errorText(AUTH_REQUIRED_MESSAGE)
    }

    return errorText(`Error moving emails: ${formatMoveError(error, moveContext)}`)
  }
}

const formatMoveError = (error: any, context: any): string => {
  const lines = [error.message || 'Unknown error']
  const statusMatch = /API call failed with status\s+(\d+)/i.exec(error.message || '')

  if (statusMatch) {
    lines.push(`Source: Microsoft Graph API (${statusMatch[1]}).`)
  } else {
    lines.push('Source: MCP/server-side validation or processing.')
  }

  lines.push(`Context: ${JSON.stringify(context)}`)
  return lines.join('\n')
}

interface MoveResult {
  success: boolean
  message: string
  refused?: Exclude<Awaited<ReturnType<typeof guardWrite>>, null>
}

interface MoveOutcome {
  id: string
  ok: boolean
  newId?: string
  error?: string
}

const moveEmailsToFolder = async (
  ctx: GraphContext,
  accessToken: string,
  emailIds: string[],
  targetFolderName: string,
  _sourceFolderName: string
): Promise<MoveResult> => {
  const { graphApiEndpoint } = ctx
  const targetFolderId = await getFolderIdByName(graphApiEndpoint, accessToken, targetFolderName)
  if (!targetFolderId) {
    return {
      success: false,
      message: `Target folder "${targetFolderName}" not found. Please specify a valid folder name.`
    }
  }

  try {
    await callGraphAPI(graphApiEndpoint, accessToken, 'GET', `me/mailFolders/${targetFolderId}`)
  } catch (error: any) {
    return {
      success: false,
      message: `Resolved folder "${targetFolderName}" to ID ${targetFolderId}, but that folder is not reachable: ${error.message}`
    }
  }

  // All or nothing: a protected message, or a protected destination, refuses
  // the whole move before any message is touched.
  const refused = await guardWrite(ctx, accessToken, 'm365_email_messages_move', {
    messageIds: emailIds,
    folderIds: [targetFolderId]
  })
  if (refused) return { success: false, message: '', refused }

  const outcomes = await mapLimit(emailIds, MOVE_CONCURRENCY, async (emailId): Promise<MoveOutcome> => {
    try {
      const moved: any = await callGraphAPI(
        graphApiEndpoint,
        accessToken,
        'POST',
        `me/messages/${encodeURIComponent(emailId)}/move`,
        { destinationId: targetFolderId }
      )
      return { id: emailId, ok: true, ...(moved?.id ? { newId: String(moved.id) } : {}) }
    } catch (error: any) {
      return { id: emailId, ok: false, error: error.message }
    }
  })
  const results = {
    successful: outcomes.filter((o) => o.ok).map((o) => o.id),
    failed: outcomes.filter((o) => !o.ok).map((o) => ({ id: o.id, error: String(o.error) }))
  }

  let message = ''

  if (results.successful.length > 0) {
    message += `Successfully moved ${results.successful.length} email(s) to "${targetFolderName}".`
  }

  if (results.failed.length > 0) {
    if (message) message += '\n\n'
    message += `Failed to move ${results.failed.length} email(s). Errors:`

    const maxErrors = Math.min(results.failed.length, 3)
    for (let i = 0; i < maxErrors; i++) {
      const failure = results.failed[i]
      /* v8 ignore next — bounded loop index < maxErrors ≤ failed.length, never undefined */
      if (!failure) continue
      message += `\n- Email ${i + 1}: ${failure.error}`
    }

    if (results.failed.length > maxErrors) {
      message += `\n...and ${results.failed.length - maxErrors} more.`
    }
  }

  const report = {
    targetFolder: targetFolderName,
    requested: emailIds.length,
    moved: results.successful.length,
    failed: results.failed.length,
    results: outcomes
  }
  message += `\n\n${JSON.stringify(report, null, 2)}`

  return {
    success: results.successful.length > 0,
    message
  }
}
