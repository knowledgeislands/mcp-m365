import os from 'node:os'
import path from 'node:path'
import {
  assembleLines,
  destinationPaths,
  parseRule,
  parseRules,
  renderAction,
  renderGroup,
  renderPredicates,
  selectBlock,
  splitOutsideQuotes,
  stripComment
} from './parser.js'
import type { AndGroup, Rule } from './types.js'

const block = (body: string, label = 'Inbound'): string => `## ${label}\n\n\`\`\`rules v1\n${body}\n\`\`\`\n`

const firstRule = (body: string): Rule => {
  const parsed = parseRules(block(body))
  expect(parsed.errors).toEqual([])
  return parsed.blocks[0]?.rules[0] as Rule
}

const errorsFor = (body: string): string[] => parseRules(block(body)).errors.map((e) => e.message)

describe('splitOutsideQuotes', () => {
  it('splits on a separator outside quotes', () => {
    expect(splitOutsideQuotes('a|b|c', '|')).toEqual(['a', 'b', 'c'])
  })

  it('leaves a separator inside quotes alone', () => {
    expect(splitOutsideQuotes('subject:"a|b"|c', '|')).toEqual(['subject:"a|b"', 'c'])
  })

  it('handles multi-character separators', () => {
    expect(splitOutsideQuotes('a -> b', '->')).toEqual(['a ', ' b'])
  })
})

describe('stripComment', () => {
  it('splits a trailing comment off', () => {
    expect(stripComment('a -> b # why')).toEqual({ body: 'a -> b ', comment: 'why' })
  })

  it('ignores a hash inside a quoted value', () => {
    expect(stripComment('subject:"a#b" -> move:X')).toEqual({ body: 'subject:"a#b" -> move:X' })
  })
})

describe('parseRules — structure', () => {
  it('labels blocks from the nearest preceding heading', () => {
    const source = `${block('* -> move:000 Unknown, suggest', 'Inbound')}\n${block('folder:"981 Delete" age:7d -> delete', 'Aged')}`
    const parsed = parseRules(source)
    expect(parsed.blocks.map((b) => b.label)).toEqual(['inbound', 'aged'])
    expect(parsed.errors).toEqual([])
  })

  it('falls back to an ordinal label when a fence has no heading above it', () => {
    const parsed = parseRules('```rules v1\n* -> move:000 Unknown\n```')
    expect(parsed.blocks[0]?.label).toBe('block1')
  })

  it('accepts a bare rule list introduced by a header line', () => {
    const parsed = parseRules('rules v1\nsender:a@b.com -> move:X')
    expect(parsed.errors).toEqual([])
    expect(parsed.blocks[0]?.label).toBe('default')
    expect(parsed.blocks[0]?.rules).toHaveLength(1)
  })

  it('reports a source with neither a fence nor a header', () => {
    expect(parseRules('sender:a@b.com -> move:X').errors[0]?.message).toMatch(/no ```rules block found/)
  })

  it('reports an entirely blank source', () => {
    expect(parseRules('   \n  ').errors[0]?.message).toMatch(/no ```rules block found/)
  })

  it('rejects an unrecognised version rather than guessing at a parse', () => {
    const parsed = parseRules(block('sender:a@b.com -> move:X').replace('rules v1', 'rules v2'))
    expect(parsed.blocks).toHaveLength(0)
    expect(parsed.errors[0]?.message).toMatch(/unsupported rules version "v2"/)
  })

  it('rejects an unterminated fence rather than running a possibly truncated rule list', () => {
    // Order is the entire specification, so a rule list that may have been cut
    // short cannot be trusted even if every rule in it parses.
    const parsed = parseRules('## Inbound\n\n```rules v1\nsender:a@b.com -> move:X\n* -> delete')
    expect(parsed.errors[0]?.message).toMatch(/unterminated ```rules block/)
    expect(parsed.blocks).toHaveLength(0)
  })

  it('accepts a closed fence with the same content', () => {
    expect(parseRules('## Inbound\n\n```rules v1\nsender:a@b.com -> move:X\n```').errors).toEqual([])
  })

  it('treats blank and comment lines as formatting only', () => {
    const parsed = parseRules(block('# a section header\n\nsender:a@b.com -> move:X\n\n# trailing note'))
    expect(parsed.blocks[0]?.rules).toHaveLength(1)
  })

  it('reports line numbers relative to the whole source', () => {
    const rule = firstRule('sender:a@b.com -> move:X')
    expect(rule.line).toBe(4)
  })
})

describe('parseRules — rule shape', () => {
  it('parses juxtaposition as AND', () => {
    const rule = firstRule('sender:*@x.com subject:"Sign in" -> move:981 Delete')
    expect(rule.groups).toHaveLength(1)
    expect(rule.groups[0]?.terms).toHaveLength(2)
  })

  it('parses `|` as OR across whole AND-groups', () => {
    const rule = firstRule('subject:a subject:b | subject:c -> move:X')
    expect(rule.groups.map((g) => g.terms.length)).toEqual([2, 1])
  })

  it('parses negation on a single predicate', () => {
    const rule = firstRule('sender:*@vendor.example.com !subject:sign -> move:981 Delete')
    const terms = rule.groups[0]?.terms ?? []
    expect(terms[1]).toMatchObject({ key: 'subject', value: 'sign', negated: true })
  })

  it('parses the match-everything fallback', () => {
    const rule = firstRule('* -> move:000 Unknown, suggest')
    expect(rule.groups[0]?.terms[0]).toEqual({ kind: 'any' })
    expect(rule.actions).toEqual([{ kind: 'move', value: '000 Unknown', quoted: false }, { kind: 'suggest' }])
  })

  it('keeps unquoted spaces in a move target', () => {
    expect(firstRule('sender:a@b.com -> move:111 Partner').actions[0]).toEqual({
      kind: 'move',
      value: '111 Partner',
      quoted: false
    })
  })

  it('records that a value was quoted', () => {
    expect(firstRule('sender:a@b.com -> move:"Junk Email"').actions[0]).toEqual({
      kind: 'move',
      value: 'Junk Email',
      quoted: true
    })
  })

  it('parses multiple comma-separated actions in order', () => {
    const rule = firstRule('folder:"111 Partner" age:7d -> move:_ARCHIVE/Success/Partner, tag:Partner, mark:read')
    expect(rule.actions.map((a) => a.kind)).toEqual(['move', 'tag', 'mark'])
  })

  it('captures the trailing comment', () => {
    expect(firstRule('sender:a@b.com -> move:X # because').comment).toBe('because')
  })

  it('reassembles a rule that wraps before its arrow', () => {
    const rule = firstRule(
      'subject:"Partner" | subject:"Partner"\n                     -> move:111 Partner   # variants'
    )
    expect(rule.groups).toHaveLength(2)
    expect(rule.line).toBe(4)
    expect(rule.comment).toBe('variants')
  })
})

describe('parseRules — diagnostics', () => {
  it('reports a rule with no arrow', () => {
    expect(errorsFor('sender:a@b.com move:X')[0]).toMatch(/no `->`/)
  })

  it('reports more than one arrow', () => {
    expect(errorsFor('a:b -> c -> d')[0]).toMatch(/more than one `->`/)
  })

  it('reports an empty predicate side', () => {
    expect(errorsFor('-> move:X')[0]).toMatch(/no predicates before/)
  })

  it('reports an empty action side', () => {
    expect(errorsFor('sender:a@b.com ->')[0]).toMatch(/no actions after/)
  })

  it('reports an unknown predicate key', () => {
    expect(errorsFor('theme:5G -> move:X')[0]).toMatch(/unknown predicate key "theme"/)
  })

  it('reports a term that is not key:value', () => {
    expect(errorsFor('sender -> move:X')[0]).toMatch(/expected key:value/)
  })

  it('reports an empty predicate value', () => {
    expect(errorsFor('sender: -> move:X')[0]).toMatch(/empty value for "sender:"/)
  })

  it('reports a stray OR bar', () => {
    expect(errorsFor('sender:a@b.com | -> move:X')[0]).toMatch(/empty predicate group/)
  })

  it.each([
    ['type:meeting -> move:X', /invalid type/],
    ['importance:urgent -> move:X', /invalid importance/],
    ['status:starred -> move:X', /invalid status/],
    ['age:7 -> move:X', /invalid age/],
    ['idle:2w -> move:X', /invalid idle: "2w"/],
    ['has:pdf -> move:X', /invalid has/]
  ])('rejects an invalid enumerated value in %s', (body, expected) => {
    expect(errorsFor(body)[0]).toMatch(expected)
  })

  it('rejects a negated match-everything term', () => {
    expect(errorsFor('!* -> move:X')[0]).toMatch(/cannot be negated/)
  })

  it('rejects `*` alongside another term', () => {
    expect(errorsFor('* sender:a@b.com -> move:X')[0]).toMatch(/sole term/)
  })

  it('rejects `*` in one arm of an OR', () => {
    expect(errorsFor('sender:a@b.com | * -> move:X')[0]).toMatch(/sole term/)
  })

  it('reports a stray action comma', () => {
    expect(errorsFor('sender:a@b.com -> move:X,')[0]).toMatch(/empty action/)
  })

  it('reports an action that is not key:value', () => {
    expect(errorsFor('sender:a@b.com -> archive')[0]).toMatch(/expected an action of the form/)
  })

  it('reports an unknown action', () => {
    expect(errorsFor('sender:a@b.com -> forward:x@y.com')[0]).toMatch(/unknown action "forward"/)
  })

  it('reports an empty action value', () => {
    expect(errorsFor('sender:a@b.com -> move:')[0]).toMatch(/empty value for "move:"/)
  })

  it('rejects a save-attachments target that looks like a path', () => {
    // A rule line names a destination the note declares elsewhere, never a
    // path — so one destination can be repointed in one place rather than on
    // every rule that writes to it.
    expect(errorsFor('sender:a@b.com -> save-attachments:/tmp/anywhere')[0]).toMatch(
      /expected a name declared in the destinations block, not a path/
    )
    expect(errorsFor('sender:a@b.com -> save-attachments:../escape')[0]).toMatch(/not a path/)
    expect(errorsFor('sender:a@b.com -> save-attachments:Receipts')[0]).toMatch(/not a path/)
  })

  it('reports an invalid mark value', () => {
    expect(errorsFor('sender:a@b.com -> mark:archived')[0]).toMatch(/invalid mark/)
  })

  it('collects every error rather than stopping at the first', () => {
    expect(errorsFor('theme:x -> move:A\nsender:b@c.com -> forward:d')).toHaveLength(2)
  })
})

describe('parseRules — destinations block', () => {
  const declaring = (body: string): string => `## Destinations\n\n\`\`\`destinations v1\n${body}\n\`\`\`\n`
  const declErrors = (body: string): string[] => parseRules(declaring(body)).errors.map((e) => e.message)

  it('reads `name = path` declarations, keeping the order and the line numbers', () => {
    const parsed = parseRules(declaring('receipts = /drive/Receipts\nsigned-contracts = /drive/Contracts'))
    expect(parsed.errors).toEqual([])
    expect(parsed.destinations).toEqual([
      { name: 'receipts', path: '/drive/Receipts', line: 4, source: 'receipts = /drive/Receipts' },
      { name: 'signed-contracts', path: '/drive/Contracts', line: 5, source: 'signed-contracts = /drive/Contracts' }
    ])
  })

  it('ignores comments and blank lines, as the rule blocks do', () => {
    const parsed = parseRules(declaring('# where the bookkeeper looks\n\nreceipts = /drive/Receipts'))
    expect(parsed.errors).toEqual([])
    expect(parsed.destinations).toHaveLength(1)
  })

  it('coexists with the rule blocks in one note', () => {
    const parsed = parseRules(`${block('* -> save-attachments:receipts')}\n${declaring('receipts = /drive/Receipts')}`)
    expect(parsed.errors).toEqual([])
    expect(parsed.blocks.map((b) => b.label)).toEqual(['inbound'])
    expect(parsed.destinations.map((d) => d.name)).toEqual(['receipts'])
  })

  it('reports a line that is not a declaration', () => {
    expect(declErrors('receipts /drive/Receipts')[0]).toMatch(/expected `name = \/path\/to\/directory`/)
  })

  it('reports a name a rule could not spell', () => {
    expect(declErrors('Receipts = /drive/Receipts')[0]).toMatch(/invalid destination name "Receipts"/)
  })

  it('reports a declaration with no path', () => {
    expect(declErrors('receipts =')[0]).toMatch(/destination "receipts" has no path/)
  })

  it('reports a relative path, which would resolve against the server’s working directory', () => {
    expect(declErrors('receipts = Receipts/incoming')[0]).toMatch(/must be an absolute path/)
  })

  it('reports the same name declared twice rather than silently taking one', () => {
    expect(declErrors('receipts = /drive/A\nreceipts = /drive/B')[0]).toMatch(/already declared on line 4/)
  })

  it('rejects an unterminated block, whose list may be truncated', () => {
    const parsed = parseRules('## Destinations\n\n```destinations v1\nreceipts = /drive/Receipts\n')
    expect(parsed.errors[0]?.message).toMatch(/unterminated ```destinations block/)
    expect(parsed.destinations).toEqual([])
  })

  it('rejects a version it does not understand', () => {
    const parsed = parseRules('## Destinations\n\n```destinations v2\nreceipts = /drive/Receipts\n```\n')
    expect(parsed.errors[0]?.message).toMatch(/unsupported destinations version "v2"/)
  })

  it('expands `~` when resolving the declared paths', () => {
    const parsed = parseRules(declaring('receipts = ~/Receipts'))
    expect(destinationPaths(parsed)).toEqual({ receipts: path.join(os.homedir(), 'Receipts') })
  })
})

describe('assembleLines', () => {
  it('reports an unterminated wrapped rule', () => {
    const { logical, errors } = assembleLines(['subject:"a" |', 'subject:"b"'], 0)
    expect(logical).toEqual([])
    expect(errors[0]?.message).toMatch(/no `->`/)
  })

  it('does not drop a blank line inside a part-assembled rule', () => {
    const { logical } = assembleLines(['subject:a |', '', 'subject:b -> move:X'], 0)
    expect(logical).toHaveLength(1)
    expect(logical[0]?.text).toBe('subject:a |  subject:b -> move:X')
  })
})

describe('parseRule', () => {
  it('is callable on an already-assembled line', () => {
    const parsed = parseRule({ line: 9, text: 'sender:a@b.com -> move:X' })
    expect('rule' in parsed && parsed.rule.line).toBe(9)
  })
})

describe('selectBlock', () => {
  const two = parseRules(
    `${block('* -> move:000 Unknown', 'Inbound')}\n${block('folder:"981 Delete" -> delete', 'Aged')}`
  )

  it('selects by label', () => {
    const selected = selectBlock(two, 'aged')
    expect('block' in selected && selected.block.rules[0]?.actions[0]?.kind).toBe('delete')
  })

  it('falls back to the sole block when a bare list was supplied', () => {
    const one = parseRules('rules v1\nsender:a@b.com -> move:X')
    expect('block' in selectBlock(one, 'inbound')).toBe(true)
  })

  it('reports when the requested label is absent and there is more than one block', () => {
    const selected = selectBlock(two, 'archive')
    expect('error' in selected && selected.error).toMatch(
      /no "archive" rules block found \(blocks present: inbound, aged\)/
    )
  })

  it('reports when there are no blocks at all', () => {
    const selected = selectBlock({ blocks: [], destinations: [], errors: [] }, 'inbound')
    expect('error' in selected && selected.error).toMatch(/blocks present: none/)
  })
})

describe('rendering', () => {
  it('renders a group back to DSL text', () => {
    const rule = firstRule('sender:*@x.com !subject:"Sign in" -> move:X')
    expect(renderGroup(rule.groups[0] as AndGroup)).toBe('sender:*@x.com !subject:"Sign in"')
  })

  it('renders the match-everything term', () => {
    expect(renderGroup(firstRule('* -> move:X').groups[0] as AndGroup)).toBe('*')
  })

  it('renders OR-groups', () => {
    expect(renderPredicates(firstRule('subject:a | subject:b -> move:X'))).toBe('subject:a | subject:b')
  })

  it('renders actions with and without values', () => {
    const rule = firstRule('* -> move:"Junk Email", suggest')
    expect(rule.actions.map(renderAction)).toEqual(['move:"Junk Email"', 'suggest'])
  })
})

describe('parseRules — thread-follow', () => {
  it('parses the thread predicate and the @thread move target', () => {
    const rule = firstRule('thread:filed -> move:@thread')
    expect(rule.groups[0]?.terms[0]).toMatchObject({ key: 'thread', value: 'filed', negated: false })
    expect(rule.actions).toEqual([{ kind: 'move', value: '@thread', quoted: false }])
  })

  it('accepts a negated thread predicate', () => {
    expect(firstRule('!thread:filed sender:a@b.com -> move:X').groups[0]?.terms[0]).toMatchObject({
      key: 'thread',
      negated: true
    })
  })

  it('rejects any thread value but filed', () => {
    expect(errorsFor('thread:open -> move:@thread')[0]).toMatch(/invalid thread: "open" \(expected filed\)/)
  })

  it('keeps a quoted "@thread" as a literal folder name', () => {
    expect(firstRule('sender:a@b.com -> move:"@thread"').actions[0]).toEqual({
      kind: 'move',
      value: '@thread',
      quoted: true
    })
  })
})

describe('parseRules — forwarded-to', () => {
  it('parses the predicate with a full address, negated or not', () => {
    expect(firstRule('forwarded-to:finance@example.com -> move:X').groups[0]?.terms[0]).toMatchObject({
      key: 'forwarded-to',
      value: 'finance@example.com',
      negated: false
    })
    expect(firstRule('!forwarded-to:"finance@example.com" -> move:X').groups[0]?.terms[0]).toMatchObject({
      key: 'forwarded-to',
      value: 'finance@example.com',
      quoted: true,
      negated: true
    })
  })

  it('rejects a wildcard or a value with spaces', () => {
    expect(errorsFor('forwarded-to:*@example.com -> move:X')[0]).toMatch(
      /invalid forwarded-to: "\*@example.com" \(expected a full address, not a pattern\)/
    )
    expect(errorsFor('forwarded-to:"finance @example.com" -> move:X')[0]).toMatch(/invalid forwarded-to/)
  })
})

describe('parseRules — categories', () => {
  const withCategories = (names: string, rules = '* -> move:000 Unknown') =>
    parseRules(
      `## Inbound\n\n\`\`\`rules v1\n${rules}\n\`\`\`\n\n## Categories\n\n\`\`\`categories v1\n${names}\n\`\`\`\n`
    )

  it('parses category:, untag: and hold', () => {
    const shield = firstRule('category:"Routed: judged" age:30d folder:"981 Delete" -> untag:"Routed: judged"')
    expect(shield.groups[0]?.terms[0]).toEqual({
      kind: 'predicate',
      key: 'category',
      value: 'Routed: judged',
      quoted: true,
      negated: false
    })
    expect(shield.actions).toEqual([{ kind: 'untag', value: 'Routed: judged', quoted: true }])
    expect(firstRule('!category:Partner -> hold').actions).toEqual([{ kind: 'hold' }])
    expect(renderAction({ kind: 'hold' })).toBe('hold')
  })

  it('refuses hold alongside another action', () => {
    expect(errorsFor('category:X -> hold, mark:read')).toEqual(['`hold` must be the rule’s only action'])
    expect(errorsFor('category:X -> move:Y, hold')).toEqual(['`hold` must be the rule’s only action'])
  })

  it('refuses a category name carrying a comma or a quote', () => {
    expect(errorsFor('category:a"b" -> move:X')[0]).toMatch(/invalid category name "a"b""/)
    expect(errorsFor('category:"a, b" -> move:X')[0]).toMatch(/invalid category name "a, b"/)
    expect(errorsFor('subject:x -> tag:"a, b"')[0]).toMatch(/invalid category name "a, b"/)
    expect(errorsFor('subject:x -> untag:"a, b"')[0]).toMatch(/invalid category name/)
  })

  it('reads the categories block, ignoring blanks and comments', () => {
    const parsed = withCategories('# the vocabulary\nRouted: judged   # kept a month\n\nPartner')
    expect(parsed.errors).toEqual([])
    expect(parsed.categories?.map((decl) => [decl.name, decl.line])).toEqual([
      ['Routed: judged', 11],
      ['Partner', 13]
    ])
  })

  it('leaves categories absent when the note declares no block', () => {
    expect(parseRules(block('* -> move:X')).categories).toBeUndefined()
  })

  it('merges two categories blocks and catches a duplicate across them', () => {
    const parsed = parseRules(
      '```categories v1\nA\n```\n\n```categories v1\nB\na\n```\n\n## Inbound\n\n```rules v1\n* -> move:X\n```\n'
    )
    expect(parsed.categories?.map((decl) => decl.name)).toEqual(['A', 'B'])
    expect(parsed.errors.map((e) => e.message)).toEqual(['category "a" is already declared on line 2'])
  })

  it('refuses a case-insensitive duplicate, a reserved setting and a bad name', () => {
    const parsed = withCategories('Partner\npartner\nprefix = Routed/\nsay "hi"')
    expect(parsed.categories?.map((decl) => decl.name)).toEqual(['Partner'])
    expect(parsed.errors.map((e) => e.message)).toEqual([
      'category "partner" is already declared on line 10',
      '`key = value` lines are reserved in the categories block — list one name per line',
      'invalid category name "say "hi"" — a name may not contain `,` or `"`'
    ])
  })

  it('rejects an unsupported categories version', () => {
    expect(parseRules('```categories v2\nA\n```\n\n```rules v1\n* -> move:X\n```\n').errors[0]?.message).toBe(
      'unsupported categories version "v2" — this engine understands v1 only'
    )
  })
})
