/**
 * The rule tools' input schemas: the Graph messageRule fields a native Outlook
 * rule needs, on create and update alike. Registration only: no handler runs.
 */
import type { McpServer } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import type { z } from 'zod'
import type { GraphContext } from '../../main/graph-client/index.js'
import { registerRulesTools } from './index.js'

const schemas = (): Map<string, z.ZodType> => {
  const tools = new Map<string, z.ZodType>()
  const server = {
    registerTool: (name: string, config: { inputSchema: z.ZodType }) => {
      tools.set(name, config.inputSchema)
    }
  } as unknown as McpServer
  registerRulesTools(server, {} as GraphContext)
  return tools
}

const FIELDS = {
  senderContains: ['example.com', 'example.org'],
  containsSubject: ['sign-in code', 'verification'],
  isMeetingRequest: true,
  isMeetingResponse: false,
  headerContains: ['List-Unsubscribe'],
  stopProcessingRules: true,
  categories: ['Legal'],
  exceptions: {
    headerContains: ['X-Keep'],
    senderContains: ['keep.example.com'],
    subjectContains: ['invoice'],
    isMeetingRequest: true,
    isMeetingResponse: true
  }
}

describe.each([
  ['m365_email_rule_create', { name: 'R' }],
  ['m365_email_rule_update', { ruleName: 'R' }]
])('%s', (tool, base) => {
  const schema = () => schemas().get(tool) as z.ZodType

  it('accepts sender and header text, a subject list, meeting conditions, stopping, categories and exceptions', () => {
    expect(schema().safeParse({ ...base, ...FIELDS }).success).toBe(true)
  })

  it('still accepts a single subject string', () => {
    expect(schema().safeParse({ ...base, containsSubject: 'urgent' }).success).toBe(true)
  })

  it.each([
    ['an unknown exception field', { exceptions: { fromAddresses: 'a@example.com' } }],
    ['a sending action', { forwardTo: ['a@example.com'] }],
    ['a sender text that is not a list', { senderContains: 'example.com' }],
    ['an empty sender text', { senderContains: [''] }],
    ['a header text that is not a list', { headerContains: 'List-Unsubscribe' }],
    ['an empty header exception', { exceptions: { headerContains: [''] } }]
  ])('refuses %s', (_label, extra) => {
    expect(schema().safeParse({ ...base, ...extra }).success).toBe(false)
  })
})
