/**
 * Email rules management module for MCP M365 server.
 */
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { GraphContext } from '../../main/graph-client/index.js'
import {
  handleCreateRule,
  handleDeleteRule,
  handleEditRuleSequence,
  handleListRules,
  handleUpdateRule
} from '../../main/rules/index.js'
import { DESTRUCTIVE_REMOTE, READ_ONLY_REMOTE, WRITE_IDEMPOTENT_REMOTE, WRITE_REMOTE } from '../../utils/annotations.js'
import { graphIdSchema } from '../../utils/odata-helpers.js'

const ruleRef = {
  ruleId: graphIdSchema.optional().describe('ID of the rule (from m365_email_rules_list)'),
  ruleName: z.string().min(1).optional().describe('Exact name of the rule, when it is unique')
}

const textList = z.array(z.string().min(1).max(255)).max(100)

/**
 * The Graph messageRule fields a native Outlook rule needs beyond addresses,
 * subject and attachments: sender text such as a domain, header text such as
 * List-Unsubscribe, meeting mail, exceptions, categories and stopping later
 * rules. Shared by create and update.
 */
const nativeRuleFields = {
  senderContains: textList
    .optional()
    .describe('Match when the sender address contains any of these strings, such as a domain: ["example.com"]'),
  containsSubject: z
    .union([z.string(), textList])
    .optional()
    .describe('Subject text the email must contain: one string, or a list of which any one matches'),
  headerContains: textList
    .optional()
    .describe('Match when the message headers contain any of these strings, such as "List-Unsubscribe" for bulk mail'),
  isMeetingRequest: z.boolean().optional().describe('Match meeting requests'),
  isMeetingResponse: z.boolean().optional().describe('Match meeting responses'),
  categories: z.array(z.string().min(1).max(255)).max(25).optional().describe('Categories to assign'),
  stopProcessingRules: z
    .boolean()
    .optional()
    .describe('Stop later rules from running on matching mail; may be the only action, for an exemption rule'),
  exceptions: z
    .object({
      senderContains: textList.optional().describe('Skip mail whose sender address contains any of these strings'),
      subjectContains: textList.optional().describe('Skip mail whose subject contains any of these strings'),
      headerContains: textList.optional().describe('Skip mail whose headers contain any of these strings'),
      isMeetingRequest: z.boolean().optional().describe('Skip meeting requests'),
      isMeetingResponse: z.boolean().optional().describe('Skip meeting responses')
    })
    .strict()
    .optional()
    .describe('Mail the rule must not act on, even when its conditions match')
}

export const registerRulesTools = (server: McpServer, ctx: GraphContext): void => {
  server.registerTool(
    'm365_email_rule_create',
    {
      description:
        'Creates an inbox rule. Conditions match sender addresses or sender text such as a domain, subject text, header text such as List-Unsubscribe, attachments or meeting mail; exceptions skip mail the same way; actions move, mark read, assign categories or stop later rules. Refused when the rule names a protected folder or category.',
      inputSchema: z
        .object({
          name: z.string().describe('Name of the rule to create'),
          fromAddresses: z.string().optional().describe('Comma-separated list of sender email addresses for the rule'),
          hasAttachments: z.boolean().optional().describe('Whether the rule applies to emails with attachments'),
          ...nativeRuleFields,
          moveToFolder: z.string().optional().describe('Name of the folder to move matching emails to'),
          markAsRead: z.boolean().optional().describe('Whether to mark matching emails as read'),
          isEnabled: z
            .boolean()
            .optional()
            .describe('Whether the rule should be enabled after creation (default: true)'),
          sequence: z
            .number()
            .int()
            .min(0)
            .max(10000)
            .optional()
            .describe(
              'Order in which the rule is executed (lower numbers run first, default: 100). Graph rejects negative values.'
            )
        })
        .strict(),
      annotations: WRITE_REMOTE
    },
    (args) => handleCreateRule(ctx, args)
  )

  server.registerTool(
    'm365_email_rule_delete',
    {
      description:
        'Deletes an inbox rule. Refused when the rule touches a protected folder or category. Preview by default.',
      inputSchema: z
        .object({
          ...ruleRef,
          dry_run: z.boolean().default(true).describe('Preview only by default; pass false to delete the rule')
        })
        .strict(),
      annotations: DESTRUCTIVE_REMOTE
    },
    (args) => handleDeleteRule(ctx, args)
  )

  server.registerTool(
    'm365_email_rule_update',
    {
      description:
        'Updates an inbox rule: rename, enable or disable, reorder, or change its conditions, exceptions and actions. Fields given replace those fields only, and an empty list clears one; the rest of the rule is kept. Refused when the rule touches a protected folder or category, before or after. Preview by default.',
      inputSchema: z
        .object({
          ...ruleRef,
          name: z.string().min(1).optional().describe('New name'),
          isEnabled: z.boolean().optional().describe('Enable (true) or disable (false) the rule'),
          sequence: z.number().int().min(0).max(10000).optional().describe('New execution order'),
          fromAddresses: z.string().optional().describe('Comma-separated sender addresses'),
          hasAttachments: z.boolean().optional().describe('Match emails with attachments'),
          moveToFolder: z.string().optional().describe('Folder path to move matching emails to'),
          markAsRead: z.boolean().optional().describe('Mark matching emails as read'),
          ...nativeRuleFields,
          dry_run: z.boolean().default(true).describe('Preview only by default; pass false to update the rule')
        })
        .strict(),
      annotations: WRITE_IDEMPOTENT_REMOTE
    },
    (args) => handleUpdateRule(ctx, args)
  )

  server.registerTool(
    'm365_email_rules_list',
    {
      description:
        "Lists inbox rules in your Outlook account; with includeDetails, each rule's conditions, exceptions and actions",
      inputSchema: z
        .object({
          includeDetails: z.boolean().optional().describe('Include detailed rule conditions and actions')
        })
        .strict(),
      annotations: READ_ONLY_REMOTE
    },
    (args) => handleListRules(ctx, args)
  )

  server.registerTool(
    'm365_email_rules_reorder',
    {
      description: 'Changes the execution order of an existing inbox rule',
      inputSchema: z
        .object({
          ruleName: z.string().describe('Name of the rule to modify'),
          sequence: z
            .number()
            .int()
            .min(0)
            .max(10000)
            .describe('New sequence value for the rule (lower numbers run first). Graph rejects negative values.')
        })
        .strict(),
      annotations: WRITE_IDEMPOTENT_REMOTE
    },
    (args) => handleEditRuleSequence(ctx, args)
  )
}
