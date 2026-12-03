import { groupSubsumes, lintRules, ruleShadows } from './lint.js'
import { parseRules } from './parser.js'
import type { AndGroup, Rule } from './types.js'

const FALLBACK = '* -> move:000 Unknown, suggest'

const lint = (body: string, options = {}) =>
  lintRules(parseRules(`## Inbound\n\n\`\`\`rules v1\n${body}\n\`\`\`\n`), options)

const codes = (body: string, options = {}): string[] => lint(body, options).map((f) => f.code)

const find = (body: string, code: string, options = {}) => lint(body, options).find((f) => f.code === code)

/** A note carrying both a rule list and the destinations block it refers to. */
const withDestinations = (body: string, declared = '/drive/Receipts') =>
  parseRules(
    [
      '## Inbound',
      '',
      '```rules v1',
      body,
      FALLBACK,
      '```',
      '',
      '## Destinations',
      '',
      '```destinations v1',
      `receipts = ${declared}`,
      '```',
      ''
    ].join('\n')
  )

const ruleOf = (text: string): Rule =>
  parseRules(`## Inbound\n\n\`\`\`rules v1\n${text}\n\`\`\`\n`).blocks[0]?.rules[0] as Rule

const groupOf = (text: string): AndGroup => ruleOf(text).groups[0] as AndGroup

describe('groupSubsumes', () => {
  it('recognises an identical condition', () => {
    expect(groupSubsumes(groupOf('sender:*@x.com -> move:A'), groupOf('sender:*@x.com -> move:B'))).toBe(true)
  })

  it('recognises a domain wildcard claiming a specific address', () => {
    expect(groupSubsumes(groupOf('sender:*@x.com -> move:A'), groupOf('sender:a@x.com -> move:B'))).toBe(true)
    expect(groupSubsumes(groupOf('sender:a@x.com -> move:A'), groupOf('sender:*@x.com -> move:B'))).toBe(false)
  })

  it('recognises a subdomain wildcard claiming a subdomain', () => {
    expect(groupSubsumes(groupOf('sender:*@*.x.com -> move:A'), groupOf('sender:*@mail.x.com -> move:B'))).toBe(true)
  })

  it('recognises that a direction-specific match implies party', () => {
    expect(groupSubsumes(groupOf('party:*@x.com -> move:A'), groupOf('sender:*@x.com -> move:B'))).toBe(true)
    expect(groupSubsumes(groupOf('sender:*@x.com -> move:A'), groupOf('party:*@x.com -> move:B'))).toBe(false)
  })

  it('does not cross incompatible directions', () => {
    expect(groupSubsumes(groupOf('to:*@x.com -> move:A'), groupOf('cc:*@x.com -> move:B'))).toBe(false)
  })

  it('recognises that a longer phrase contains a shorter one', () => {
    expect(groupSubsumes(groupOf('subject:BFBS -> move:A'), groupOf('subject:"BFBS Follow up" -> move:B'))).toBe(true)
    expect(groupSubsumes(groupOf('subject:"BFBS Follow up" -> move:A'), groupOf('subject:BFBS -> move:B'))).toBe(false)
  })

  it('treats the match-everything term as claiming everything', () => {
    expect(groupSubsumes(groupOf('* -> move:A'), groupOf('sender:a@x.com -> move:B'))).toBe(true)
  })

  it('refuses to reason about a negation in the earlier rule', () => {
    expect(groupSubsumes(groupOf('sender:*@x.com !subject:sign -> move:A'), groupOf('sender:*@x.com -> move:B'))).toBe(
      false
    )
  })

  it('ignores a negated term when using the later rule as evidence', () => {
    expect(groupSubsumes(groupOf('sender:*@x.com -> move:A'), groupOf('sender:*@x.com !subject:sign -> move:B'))).toBe(
      true
    )
  })

  it('recognises a category under a prefix, or a narrower prefix, claiming the wider prefix', () => {
    expect(groupSubsumes(groupOf('category:"HNR/*" -> move:X'), groupOf('category:HNR/Sky -> move:Y'))).toBe(true)
    expect(groupSubsumes(groupOf('category:"HNR/*" -> move:X'), groupOf('category:"hnr/s*" -> move:Y'))).toBe(true)
    expect(groupSubsumes(groupOf('category:"HNR/*" -> move:X'), groupOf('category:TMX/Sky -> move:Y'))).toBe(false)
    expect(groupSubsumes(groupOf('category:HNR/Sky -> move:X'), groupOf('category:"HNR/*" -> move:Y'))).toBe(false)
  })

  it('does not relate unrelated keys', () => {
    expect(groupSubsumes(groupOf('type:calendar-invite -> move:A'), groupOf('subject:BFBS -> move:B'))).toBe(false)
  })
})

describe('ruleShadows', () => {
  it('needs every OR-arm of the later rule to be claimed', () => {
    const earlier = ruleOf('subject:alpha -> move:A')
    expect(ruleShadows(earlier, ruleOf('subject:"alpha one" | subject:"alpha two" -> move:B'))).toBe(true)
    expect(ruleShadows(earlier, ruleOf('subject:"alpha one" | subject:beta -> move:B'))).toBe(false)
  })
})

describe('lintRules — fallback', () => {
  it('accepts a block ending in the fallback', () => {
    expect(codes(`sender:*@x.com -> move:A\n${FALLBACK}`)).toEqual([])
  })

  it('fails a block with no fallback', () => {
    expect(find('sender:*@x.com -> move:A', 'missing-fallback')?.severity).toBe('error')
  })

  it('fails an empty block', () => {
    expect(find('# nothing here', 'missing-fallback')).toBeDefined()
  })

  it('flags a fallback that is not last', () => {
    const findings = lint(`${FALLBACK}\nsender:*@x.com -> move:A`)
    expect(findings.find((f) => f.code === 'misplaced-fallback')?.message).toMatch(/position 1 of 2/)
  })

  it('only requires a fallback in the blocks asked for', () => {
    const parsed = parseRules('## Aged\n\n```rules v1\nfolder:"981 Delete" age:7d -> delete\n```\n')
    expect(lintRules(parsed, { requireFallbackIn: [] }).map((f) => f.code)).toEqual([])
  })
})

describe('lintRules — shadowing', () => {
  it('catches a seeded shadowing case', () => {
    const finding = find(
      `sender:*@x.com -> move:981 Delete\nsender:billing@x.com -> move:282 Finance\n${FALLBACK}`,
      'shadowed-rule'
    )
    expect(finding?.severity).toBe('error')
    expect(finding?.message).toMatch(/unreachable/)
    expect(finding?.message).toMatch(/mail intended for "_TRIAGE\/282 Finance" is going to "_TRIAGE\/981 Delete"/)
  })

  it('catches the calendar-invite / project-route collision when the ordering is reverted', () => {
    // The Phase 2 fix put the project block above the action block. Reverting it
    // does not make the project rule *unreachable* — invites are only some of
    // its traffic — so the broad-rule check is what must catch it.
    const reverted = `type:calendar-invite -> move:101 Do\nsubject:"BFBS" -> move:111 Partner\n${FALLBACK}`
    const finding = find(reverted, 'broad-rule-collision')
    expect(finding?.message).toMatch(/_TRIAGE\/111 Partner/)
  })

  it('omits the destination clause when both rules land in the same folder', () => {
    const finding = find(
      `sender:*@x.com -> move:981 Delete\nsender:billing@x.com -> move:981 Delete\n${FALLBACK}`,
      'shadowed-rule'
    )
    expect(finding?.message).not.toMatch(/mail intended for/)
  })

  it('reports only the first rule that shadows a given rule', () => {
    const findings = lint(`sender:*@x.com -> move:A\nsender:*@x.com -> move:B\nsender:c@x.com -> move:C\n${FALLBACK}`)
    expect(findings.filter((f) => f.code === 'shadowed-rule')).toHaveLength(2)
  })

  it('never reports the fallback as shadowed', () => {
    expect(codes(`sender:*@x.com -> move:A\n${FALLBACK}`)).not.toContain('shadowed-rule')
  })
})

describe('lintRules — broad-rule collisions', () => {
  it('suppresses the finding when the precedence has been reviewed', () => {
    const body = `status:flagged -> move:102 Urgent   # lint:allow-collision — a manual flag beats topic routing\nparty:*@partner.example.com -> move:111 Partner\n${FALLBACK}`
    expect(codes(body)).not.toContain('broad-rule-collision')
  })

  it('does not flag a broad rule with nothing but the fallback below it', () => {
    expect(codes(`type:calendar-invite -> move:101 Do\n${FALLBACK}`)).not.toContain('broad-rule-collision')
  })

  it('does not count other broad rules as pre-empted', () => {
    expect(codes(`type:calendar-invite -> move:101 Do\nstatus:flagged -> move:102 Urgent\n${FALLBACK}`)).not.toContain(
      'broad-rule-collision'
    )
  })

  it('truncates a long destination list', () => {
    const targets = ['A', 'B', 'C', 'D', 'E', 'F'].map((n, i) => `subject:s${i} -> move:${n}`).join('\n')
    expect(
      find(`type:calendar-invite -> move:101 Do\n${targets}\n${FALLBACK}`, 'broad-rule-collision')?.message
    ).toMatch(/, …\)/)
  })

  it('handles a broad rule with no move action', () => {
    expect(
      find(`status:flagged -> mark:read\nsubject:x -> move:A\n${FALLBACK}`, 'broad-rule-collision')?.message
    ).toMatch(/goes to "its actions"/)
  })
})

describe('lintRules — hygiene', () => {
  it('reports an exact duplicate', () => {
    const finding = find(`sender:*@x.com -> move:A\nsender:*@x.com -> move:A\n${FALLBACK}`, 'duplicate-rule')
    expect(finding?.severity).toBe('warning')
    expect(finding?.message).toMatch(/duplicates the rule at line 4/)
  })

  it('suggests consolidating sender and to rules over one domain', () => {
    const finding = find(`sender:*@x.com -> move:A\nto:*@x.com -> move:A\n${FALLBACK}`, 'party-consolidation')
    expect(finding?.message).toMatch(/a single `party:\*@x\.com` rule would cover them/)
  })

  it('does not suggest consolidation across different destinations', () => {
    expect(codes(`sender:*@x.com -> move:A\nto:*@x.com -> move:B\n${FALLBACK}`)).not.toContain('party-consolidation')
  })

  it('does not suggest consolidation without a sender rule', () => {
    expect(codes(`to:*@x.com -> move:A\ncc:*@x.com -> move:A\n${FALLBACK}`)).not.toContain('party-consolidation')
  })

  it('ignores multi-term and negated groups when consolidating', () => {
    expect(codes(`sender:*@x.com subject:y -> move:A\n!to:*@x.com -> move:A\n${FALLBACK}`)).not.toContain(
      'party-consolidation'
    )
  })

  it('ignores rules with no move target when consolidating', () => {
    expect(codes(`sender:*@x.com -> mark:read\nto:*@x.com -> mark:read\n${FALLBACK}`)).not.toContain(
      'party-consolidation'
    )
  })

  it('flags an address predicate with no @', () => {
    expect(find(`sender:db.example.net -> move:A\n${FALLBACK}`, 'malformed-address')?.message).toMatch(
      /will never match/
    )
  })

  it('flags a forwarded-to value with no @, and leaves a full address alone', () => {
    expect(find(`forwarded-to:finance -> move:A\n${FALLBACK}`, 'malformed-address')?.message).toMatch(
      /`forwarded-to:` expects a full address; "finance" has no `@`/
    )
    expect(codes(`forwarded-to:finance@example.com -> move:A\n${FALLBACK}`)).not.toContain('malformed-address')
  })

  it('does not treat other predicates as addresses', () => {
    expect(codes(`subject:invoice -> move:A\n${FALLBACK}`)).not.toContain('malformed-address')
  })

  it('checks move targets against a supplied folder list', () => {
    const findings = lint(`sender:*@x.com -> move:111 Partner\n${FALLBACK}`, {
      knownFolders: ['_TRIAGE/111 Partner']
    })
    expect(findings.find((f) => f.code === 'unknown-folder')?.message).toMatch(
      /"_TRIAGE\/000 Unknown" is not among the 1 known folders/
    )
  })

  it('checks save-attachments targets against the destinations the note declares', () => {
    // Both halves are in the same note now, so this is a consistency check
    // over one file: a typo on either side is caught before a run starts.
    const findings = lintRules(withDestinations('sender:*@x.com -> save-attachments:invoices, move:000 Unknown'))
    expect(findings.find((f) => f.code === 'unknown-destination')?.message).toMatch(
      /"invoices" is not declared \(declared: receipts\)/
    )
  })

  it('says so when the note declares no destinations block at all', () => {
    const findings = lint(`sender:*@x.com -> save-attachments:receipts, move:000 Unknown\n${FALLBACK}`)
    expect(findings.find((f) => f.code === 'unknown-destination')?.message).toMatch(
      /the note declares no destinations block/
    )
  })

  it('accepts a target the note declares', () => {
    const findings = lintRules(withDestinations('sender:*@x.com -> save-attachments:receipts, move:000 Unknown'))
    expect(findings.map((f) => f.code)).not.toContain('unknown-destination')
  })

  it('checks a declared path against the roots the server permits', () => {
    // The note chooses the folder; the server chooses the area it may sit in.
    const findings = lintRules(withDestinations('sender:*@x.com -> save-attachments:receipts, move:000 Unknown'), {
      attachmentRoots: ['/drive/Exec']
    })
    expect(findings.find((f) => f.code === 'destination-outside-roots')?.message).toMatch(
      /"receipts" resolves outside the 1 permitted attachment root/
    )
  })

  it('accepts a declared path inside the roots', () => {
    const findings = lintRules(withDestinations('sender:*@x.com -> save-attachments:receipts, move:000 Unknown'), {
      attachmentRoots: ['/drive/Receipts']
    })
    expect(findings.map((f) => f.code)).not.toContain('destination-outside-roots')
  })

  it('refuses any declared destination when the server has no roots', () => {
    const findings = lintRules(withDestinations('sender:*@x.com -> save-attachments:receipts, move:000 Unknown'), {
      attachmentRoots: []
    })
    expect(findings.find((f) => f.code === 'destination-outside-roots')?.message).toMatch(
      /no attachment roots configured/
    )
  })

  it('skips the roots check when the caller supplies none', () => {
    expect(
      lintRules(withDestinations('sender:*@x.com -> save-attachments:receipts, move:000 Unknown')).map((f) => f.code)
    ).not.toContain('destination-outside-roots')
  })

  it('skips the folder check when no taxonomy is supplied', () => {
    expect(codes(`sender:*@x.com -> move:Nowhere\n${FALLBACK}`)).not.toContain('unknown-folder')
  })

  it('surfaces parse errors as findings with their source line', () => {
    const finding = find(`theme:x -> move:A\n${FALLBACK}`, 'parse-error')
    expect(finding).toMatchObject({ severity: 'error', line: 4, source: 'theme:x -> move:A' })
  })

  it('surfaces a source-less parse error', () => {
    expect(lintRules(parseRules('```rules v9\n* -> move:A\n```')).map((f) => f.code)).toEqual(['parse-error'])
  })

  it('orders findings by line', () => {
    const lines = lint(
      `sender:*@x.com -> move:A\nsender:a@x.com -> move:B\nsender:db.example.net -> move:C\n${FALLBACK}`
    ).map((f) => f.line)
    expect(lines).toEqual([...lines].sort((a, b) => a - b))
  })
})

describe('lintRules — thread-follow', () => {
  it('blocks @thread on a group that does not test thread:filed', () => {
    const finding = find(`sender:*@x.com -> move:@thread\n${FALLBACK}`, 'thread-target-without-thread')
    expect(finding?.severity).toBe('error')
    expect(finding?.message).toMatch(/`sender:\*@x\.com` — `move:@thread` needs `thread:filed`/)
  })

  it('checks every OR-arm, and a negated test does not count', () => {
    expect(codes(`thread:filed | sender:*@x.com -> move:@thread\n${FALLBACK}`)).toContain(
      'thread-target-without-thread'
    )
    expect(codes(`!thread:filed -> move:@thread\n${FALLBACK}`)).toContain('thread-target-without-thread')
  })

  it('accepts the thread-follow line', () => {
    expect(codes(`thread:filed -> move:@thread  # lint:allow-collision\n${FALLBACK}`)).toEqual([])
  })

  it('counts thread:filed as broad and names @thread as its destination', () => {
    const finding = find(`thread:filed -> move:@thread\nsubject:x -> move:A\n${FALLBACK}`, 'broad-rule-collision')
    expect(finding?.message).toMatch(/goes to "@thread"/)
  })

  it('does not check @thread against the known folders', () => {
    expect(
      codes(`thread:filed -> move:@thread  # lint:allow-collision\n${FALLBACK}`, {
        knownFolders: ['_TRIAGE/000 Unknown']
      })
    ).toEqual([])
  })
})

describe('lintRules — outside _TRIAGE', () => {
  it('refuses a non-move action on a rule that names a folder outside _TRIAGE', () => {
    const found = find(
      'folder:"D12/04 Decide" idle:14d -> move:D12/10 Deposit, mark:read, delete',
      'outside-triage-action'
    )
    expect(found).toMatchObject({
      severity: 'error',
      line: 4,
      message: '"D12/04 Decide" is outside _TRIAGE, where the engine allows only move: — not mark:read, delete'
    })
  })

  it('accepts a move, and leaves _TRIAGE folders, negated folders and folder-free rules alone', () => {
    for (const body of [
      'folder:"D12/04 Decide" idle:14d -> move:D12/10 Deposit, suggest',
      'folder:"981 Delete" age:7d -> delete',
      'folder:"_TRIAGE/981 Delete" age:7d -> delete',
      '!folder:"D12/04 Decide" age:7d -> delete',
      'age:7d -> delete'
    ])
      expect(codes(body)).not.toContain('outside-triage-action')
  })

  it('counts idle: as a broad predicate', () => {
    expect(codes(`idle:14d -> move:Y\nsender:a@example.com -> move:Z\n${FALLBACK}`)).toContain('broad-rule-collision')
  })
})

describe('lintRules — categories', () => {
  /** A note with an inbound block and, when `declared` is given, a categories block. */
  const note = (body: string, declared?: string) =>
    parseRules(
      [
        '## Inbound',
        '',
        '```rules v1',
        body,
        FALLBACK,
        '```',
        ...(declared === undefined ? [] : ['', '## Categories', '', '```categories v1', declared, '```']),
        ''
      ].join('\n')
    )
  const categoryFindings = (body: string, declared?: string) =>
    lintRules(note(body, declared)).filter((finding) => finding.code.includes('categor'))

  it('accepts names the block declares, in any position', () => {
    expect(
      categoryFindings(
        'category:"Routed: judged" -> untag:"Routed: judged", tag:Partner\n!category:Partner -> hold',
        'Routed: judged\nPartner'
      )
    ).toEqual([])
  })

  it('reports each undeclared name once per rule as an error', () => {
    const found = categoryFindings('category:Typo -> untag:Typo, tag:Other', 'Partner')
    expect(found.map((f) => [f.severity, f.code, f.message])).toEqual([
      ['error', 'unknown-category', 'category "Typo" is not declared in the categories block (declared: Partner)'],
      ['error', 'unknown-category', 'category "Other" is not declared in the categories block (declared: Partner)']
    ])
  })

  it('names an empty block as declaring none', () => {
    expect(categoryFindings('subject:x -> tag:A', '# nothing yet')[0]?.message).toBe(
      'category "A" is not declared in the categories block (declared: none)'
    )
  })

  it('warns on a case variant of a declared name', () => {
    const found = categoryFindings('category:partner -> hold', 'Partner')
    expect(found.map((f) => [f.severity, f.code, f.message])).toEqual([
      [
        'warning',
        'category-case',
        'category "partner" is declared as "Partner" — it still matches, but spell it one way'
      ]
    ])
  })

  it('warns once, at the first reader, when categories are tested or removed without a block', () => {
    const found = categoryFindings('subject:a -> tag:A\nsubject:b -> untag:A\ncategory:A -> hold')
    expect(found.map((f) => [f.severity, f.code, f.line])).toEqual([['warning', 'undeclared-categories', 5]])
    expect(categoryFindings('category:A -> move:X')).toHaveLength(1)
  })

  it('stays quiet for tag: alone without a block, as the live note uses it', () => {
    expect(categoryFindings('subject:a -> tag:5G-EMERGE, move:X')).toEqual([])
  })

  it('accepts a category: prefix that covers a declared name, and refuses one that covers none', () => {
    expect(categoryFindings('category:"HNR/*" -> hold', 'HNR/Sky\nPartner')).toEqual([])
    expect(categoryFindings('category:"hnr/*" -> hold', 'HNR/Sky')).toEqual([])
    const found = categoryFindings('category:"TMX/*" -> hold', 'HNR/Sky')
    expect(found.map((f) => [f.code, f.message])).toEqual([
      ['unknown-category', 'category prefix "TMX/*" covers no category declared in the categories block']
    ])
  })

  it('does not treat category: as a broad predicate', () => {
    expect(codes(`category:A -> move:Y\nsender:a@example.com -> move:Z\n${FALLBACK}`)).not.toContain(
      'broad-rule-collision'
    )
  })
})
