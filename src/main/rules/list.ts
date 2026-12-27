/**
 * List rules functionality
 */

import { AUTH_REQUIRED_MESSAGE } from '../../utils/errors.js'
import { errorText } from '../../utils/results.js'
import { callGraphAPI, type GraphContext } from '../graph-client/index.js'

export const handleListRules = async (ctx: GraphContext, args: any): Promise<any> => {
  const includeDetails = args.includeDetails === true

  try {
    const accessToken = await ctx.ensureAuthenticated()
    const rules = await getInboxRules(ctx.graphApiEndpoint, accessToken)
    const formattedRules = formatRulesList(rules, includeDetails)

    return {
      content: [{ type: 'text', text: formattedRules }]
    }
  } catch (error: any) {
    if (error.message === 'Authentication required') {
      return errorText(AUTH_REQUIRED_MESSAGE)
    }

    return errorText(`Error listing rules: ${error.message}`)
  }
}

export const getInboxRules = async (graphApiEndpoint: string, accessToken: string): Promise<any[]> => {
  const response = await callGraphAPI(graphApiEndpoint, accessToken, 'GET', 'me/mailFolders/inbox/messageRules', null)

  return response.value || []
}

const formatRulesList = (rules: any[], includeDetails: boolean): string => {
  if (!rules || rules.length === 0) {
    return "No inbox rules found.\n\nTip: You can create rules using the 'm365_email_rule_create' tool. Rules are processed in order of their sequence number (lower numbers are processed first)."
  }

  const sortedRules = [...rules].sort((a, b) => {
    return (a.sequence || 9999) - (b.sequence || 9999)
  })

  if (includeDetails) {
    const detailedRules = sortedRules.map((rule, index) => {
      let ruleText = `${index + 1}. ${rule.displayName}${rule.isEnabled ? '' : ' (Disabled)'} - Sequence: ${rule.sequence || 'N/A'}`

      const conditions = formatPredicates(rule.conditions)
      if (conditions) {
        ruleText += `\n   Conditions: ${conditions}`
      }

      const exceptions = formatPredicates(rule.exceptions)
      if (exceptions) {
        ruleText += `\n   Exceptions: ${exceptions}`
      }

      const actions = formatRuleActions(rule)
      if (actions) {
        ruleText += `\n   Actions: ${actions}`
      }

      return ruleText
    })

    return `Found ${rules.length} inbox rules (sorted by execution order):\n\n${detailedRules.join('\n\n')}\n\nRules are processed in order of their sequence number. You can change rule order using the 'm365_email_rules_reorder' tool.`
  } else {
    const simpleRules = sortedRules.map((rule, index) => {
      return `${index + 1}. ${rule.displayName}${rule.isEnabled ? '' : ' (Disabled)'} - Sequence: ${rule.sequence || 'N/A'}`
    })

    return `Found ${rules.length} inbox rules (sorted by execution order):\n\n${simpleRules.join('\n')}\n\nTip: Use 'm365_email_rules_list with includeDetails=true' to see more information about each rule.`
  }
}

const quoted = (values: unknown[]): string => values.map((v) => `"${v}"`).join(', ')

/** A rule's conditions or exceptions: both are Graph messageRulePredicates. */
const formatPredicates = (predicates: any): string => {
  const parts: string[] = []

  if (predicates?.fromAddresses?.length > 0) {
    const senders = predicates.fromAddresses.map((addr: any) => addr.emailAddress.address).join(', ')
    parts.push(`From: ${senders}`)
  }

  if (predicates?.senderContains?.length > 0) {
    parts.push(`Sender contains: ${quoted(predicates.senderContains)}`)
  }

  if (predicates?.subjectContains?.length > 0) {
    parts.push(`Subject contains: ${quoted(predicates.subjectContains)}`)
  }

  if (predicates?.headerContains?.length > 0) {
    parts.push(`Header contains: ${quoted(predicates.headerContains)}`)
  }

  if (predicates?.bodyContains?.length > 0) {
    parts.push(`Body contains: ${quoted(predicates.bodyContains)}`)
  }

  if (predicates?.hasAttachment === true) {
    parts.push('Has attachment')
  }

  if (predicates?.importance) {
    parts.push(`Importance: ${predicates.importance}`)
  }

  if (predicates?.isMeetingRequest === true) {
    parts.push('Meeting request')
  }

  if (predicates?.isMeetingResponse === true) {
    parts.push('Meeting response')
  }

  return parts.join('; ')
}

const formatRuleActions = (rule: any): string => {
  const actions: string[] = []

  if (rule.actions?.moveToFolder) {
    actions.push(`Move to folder: ${rule.actions.moveToFolder}`)
  }

  if (rule.actions?.copyToFolder) {
    actions.push(`Copy to folder: ${rule.actions.copyToFolder}`)
  }

  if (rule.actions?.markAsRead === true) {
    actions.push('Mark as read')
  }

  if (rule.actions?.assignCategories?.length > 0) {
    actions.push(`Assign categories: ${rule.actions.assignCategories.join(', ')}`)
  }

  if (rule.actions?.markImportance) {
    actions.push(`Mark importance: ${rule.actions.markImportance}`)
  }

  if (rule.actions?.forwardTo?.length > 0) {
    const recipients = rule.actions.forwardTo.map((r: any) => r.emailAddress.address).join(', ')
    actions.push(`Forward to: ${recipients}`)
  }

  if (rule.actions?.delete === true) {
    actions.push('Delete')
  }

  if (rule.actions?.stopProcessingRules === true) {
    actions.push('Stop processing more rules')
  }

  return actions.join('; ')
}
