/**
 * Static checks over a parsed rule list.
 *
 * The rule file is a flat, ordered, first-match-wins list, so almost every
 * defect it can carry is an ordering defect — a rule that can never fire, or a
 * broad rule sitting above the specific rules it will swallow. Those are the
 * two checks that matter; the rest are hygiene.
 *
 * No mailbox access: lint is a pure function of the rule text (plus, optionally,
 * a caller-supplied list of folders that exist).
 */

import { withinRootsLexically } from '../../utils/paths.js'
import {
  actionsRefusedOutsideTriage,
  isThreadTarget,
  isTriagePath,
  resolveFolderTerm,
  resolveMoveTarget
} from './folders.js'
import { renderAction, renderGroup, renderPredicates } from './parser.js'
import {
  type AndGroup,
  BROAD_KEYS,
  type CategoryDecl,
  type DestinationDecl,
  type ParseResult,
  type PredicateKey,
  type PredicateTerm,
  type Rule,
  type RuleBlock,
  type Term,
  THREAD_TARGET
} from './types.js'

export type LintSeverity = 'error' | 'warning' | 'info'

export interface LintFinding {
  severity: LintSeverity
  code: string
  /** 1-based line number in the source. */
  line: number
  message: string
  source?: string
}

export interface LintOptions {
  /**
   * Folder paths known to exist. When supplied, every `move:` target is checked
   * against it. Omitted (the default) the check is skipped — the server holds no
   * folder state, so the caller passes the taxonomy it considers canonical.
   */
  knownFolders?: readonly string[]
  /**
   * Directories the server permits attachments to be written into, from
   * `MCP_M365_ATTACHMENT_ROOTS`. When supplied, every path the note declares in
   * its ```destinations block is checked against them. A destination the server
   * would refuse is better caught here than one message at a time, part-way
   * through a pass that has already started moving mail.
   */
  attachmentRoots?: readonly string[]
  /** Block labels that must end in a `*` fallback rule. Defaults to `['inbound']`. */
  requireFallbackIn?: readonly string[]
}

/** A rule comment carrying this marker suppresses its broad-rule collision finding. */
export const ALLOW_COLLISION = 'lint:allow-collision'

const ADDRESS_KEYS: readonly PredicateKey[] = ['party', 'sender', 'to', 'cc']
const TEXT_KEYS: readonly PredicateKey[] = ['subject', 'body']

const isPredicate = (term: Term): term is PredicateTerm => term.kind === 'predicate'

/** Does every address matching `narrow` also match `broad`? Conservative — an unclear case returns false. */
const patternSubsumes = (broad: string, narrow: string): boolean => {
  const b = broad.toLowerCase()
  const n = narrow.toLowerCase()
  if (b === n) return true

  const bAt = b.lastIndexOf('@')
  const nAt = n.lastIndexOf('@')
  if (bAt === -1 || nAt === -1) return false

  const bDomain = b.slice(bAt + 1)
  const nDomain = n.slice(nAt + 1)
  const domainOk = bDomain.startsWith('*.')
    ? nDomain === bDomain.slice(2) || nDomain.endsWith(`.${bDomain.slice(2)}`)
    : bDomain === nDomain
  if (!domainOk) return false

  const bLocal = b.slice(0, bAt)
  return bLocal === '*' || bLocal === n.slice(0, nAt)
}

/**
 * Does term `u` holding guarantee term `t` holds? Used to decide whether an
 * earlier rule already claims everything a later rule was written for.
 */
const implies = (u: PredicateTerm, t: PredicateTerm): boolean => {
  if (u.key === t.key && u.value.toLowerCase() === t.value.toLowerCase()) return true
  if (ADDRESS_KEYS.includes(t.key) && ADDRESS_KEYS.includes(u.key)) {
    // A direction-specific match implies the direction-agnostic `party:`; the reverse does not hold.
    if (t.key !== 'party' && t.key !== u.key) return false
    return patternSubsumes(t.value, u.value)
  }
  // A category under a prefix, or a narrower prefix, guarantees the wider prefix: `category:HNR/A` implies `category:HNR/*`.
  if (u.key === 'category' && t.key === 'category' && t.value.endsWith('*'))
    return u.value.toLowerCase().startsWith(t.value.slice(0, -1).toLowerCase())
  // A longer phrase contains a shorter one: matching `subject:"BFBS Follow"` guarantees matching `subject:BFBS`.
  if (u.key === t.key && TEXT_KEYS.includes(t.key)) return u.value.toLowerCase().includes(t.value.toLowerCase())
  return false
}

/**
 * Does group `h` claim everything group `g` claims? True when every condition
 * `h` imposes is already guaranteed by some condition of `g`.
 *
 * A negated term in `h` makes the answer unknowable here, so we answer false —
 * lint would rather miss a shadow than invent one.
 */
export const groupSubsumes = (h: AndGroup, g: AndGroup): boolean => {
  if (h.terms.some((term) => isPredicate(term) && term.negated)) return false
  return h.terms.every((t) => {
    if (t.kind === 'any') return true
    return g.terms.some((u) => isPredicate(u) && !u.negated && implies(u, t))
  })
}

/** Is `later` unreachable because `earlier` already claims every message it would match? */
export const ruleShadows = (earlier: Rule, later: Rule): boolean =>
  later.groups.length > 0 && later.groups.every((g) => earlier.groups.some((h) => groupSubsumes(h, g)))

/** A rule built only from content-agnostic predicates — it cuts across every topic below it. */
const isBroad = (rule: Rule): boolean =>
  rule.groups.length > 0 &&
  rule.groups.every(
    (group) => group.terms.length > 0 && group.terms.every((term) => isPredicate(term) && BROAD_KEYS.includes(term.key))
  )

const isFallback = (rule: Rule): boolean =>
  rule.groups.length === 1 && (rule.groups[0] as AndGroup).terms.every((term) => term.kind === 'any')

const destinationOf = (rule: Rule): string | null => {
  const move = rule.actions.find((action) => action.kind === 'move')
  if (!move) return null
  return isThreadTarget(move) ? THREAD_TARGET : resolveMoveTarget(move)
}

/** Canonical text for a rule, used to spot exact duplicates regardless of spacing or comments. */
const canonical = (rule: Rule): string =>
  `${renderPredicates(rule)} -> ${rule.actions.map(renderAction).join(', ')}`.toLowerCase()

const checkFallback = (block: RuleBlock, findings: LintFinding[]): void => {
  const { rules } = block
  const last = rules[rules.length - 1]
  if (!last || !isFallback(last)) {
    findings.push({
      severity: 'error',
      code: 'missing-fallback',
      line: last ? last.line : block.startLine,
      message: `the "${block.label}" block must end with the fallback rule \`* -> move:000 Unknown, suggest\` so no message is ever silently unclassified`
    })
  }
  rules.forEach((rule, index) => {
    if (isFallback(rule) && index !== rules.length - 1) {
      findings.push({
        severity: 'error',
        code: 'misplaced-fallback',
        line: rule.line,
        message: `the match-everything rule is at position ${index + 1} of ${rules.length} — every rule below it is unreachable`,
        source: rule.source
      })
    }
  })
}

const checkDuplicates = (rules: readonly Rule[], findings: LintFinding[]): void => {
  const seen = new Map<string, Rule>()
  for (const rule of rules) {
    const key = canonical(rule)
    const first = seen.get(key)
    if (first) {
      findings.push({
        severity: 'warning',
        code: 'duplicate-rule',
        line: rule.line,
        message: `duplicates the rule at line ${first.line}`,
        source: rule.source
      })
      continue
    }
    seen.set(key, rule)
  }
}

const checkShadowing = (rules: readonly Rule[], findings: LintFinding[]): void => {
  for (let i = 0; i < rules.length; i++) {
    const later = rules[i] as Rule
    if (isFallback(later)) continue
    for (let j = 0; j < i; j++) {
      const earlier = rules[j] as Rule
      if (!ruleShadows(earlier, later)) continue
      const earlierDest = destinationOf(earlier)
      const laterDest = destinationOf(later)
      findings.push({
        severity: 'error',
        code: 'shadowed-rule',
        line: later.line,
        message:
          `unreachable: the rule at line ${earlier.line} (\`${renderPredicates(earlier)}\`) already claims every message this would match` +
          (earlierDest && laterDest && earlierDest !== laterDest
            ? ` — mail intended for "${laterDest}" is going to "${earlierDest}"`
            : ''),
        source: later.source
      })
      break
    }
  }
}

/**
 * Broad rules (`type:`, `status:`, `importance:`, `age:` only) claim mail
 * across every topic below them. That is usually deliberate — but it is also
 * exactly how calendar invites for project mail ended up in the action folder
 * instead of their project folder, so each one is reported once with the
 * destinations it can pre-empt. Add `# lint:allow-collision` to the rule once
 * the precedence is a considered decision.
 */
const checkBroadCollisions = (rules: readonly Rule[], findings: LintFinding[]): void => {
  rules.forEach((rule, index) => {
    if (!isBroad(rule) || rule.comment?.includes(ALLOW_COLLISION)) return
    const own = destinationOf(rule)
    const preempted = new Set<string>()
    for (let j = index + 1; j < rules.length; j++) {
      const later = rules[j] as Rule
      if (isFallback(later) || isBroad(later)) continue
      const dest = destinationOf(later)
      if (dest && dest !== own) preempted.add(dest)
    }
    if (preempted.size === 0) return
    const sample = [...preempted].slice(0, 5).join(', ')
    findings.push({
      severity: 'info',
      code: 'broad-rule-collision',
      line: rule.line,
      message:
        `broad rule — any message it matches goes to "${own ?? 'its actions'}" even when a later rule was written for it ` +
        `(${preempted.size} other destination${preempted.size === 1 ? '' : 's'} below: ${sample}${preempted.size > 5 ? ', …' : ''}). ` +
        `Add \`# ${ALLOW_COLLISION}\` once this precedence is intended.`,
      source: rule.source
    })
  })
}

/**
 * A `sender:` and a `to:`/`cc:` rule over the same domain with the same
 * destination are one `party:` rule written twice.
 */
const checkPartyConsolidation = (rules: readonly Rule[], findings: LintFinding[]): void => {
  const byDomainDest = new Map<string, { rule: Rule; key: PredicateKey }[]>()
  for (const rule of rules) {
    const dest = destinationOf(rule)
    if (!dest) continue
    for (const group of rule.groups) {
      if (group.terms.length !== 1) continue
      const [term] = group.terms
      if (!term || !isPredicate(term) || term.negated) continue
      if (term.key !== 'sender' && term.key !== 'to' && term.key !== 'cc') continue
      const key = `${term.value.toLowerCase()}::${dest}`
      const bucket = byDomainDest.get(key) ?? []
      bucket.push({ rule, key: term.key })
      byDomainDest.set(key, bucket)
    }
  }

  for (const [key, bucket] of byDomainDest) {
    const directions = new Set(bucket.map((b) => b.key))
    if (!directions.has('sender') || directions.size < 2) continue
    const last = bucket[bucket.length - 1] as { rule: Rule; key: PredicateKey }
    const pattern = key.split('::')[0] as string
    findings.push({
      severity: 'info',
      code: 'party-consolidation',
      line: last.rule.line,
      message: `\`${[...directions].sort().join('`/`')}\` rules for ${pattern} share a destination — a single \`party:${pattern}\` rule would cover them`,
      source: last.rule.source
    })
  }
}

const checkAddressPatterns = (rules: readonly Rule[], findings: LintFinding[]): void => {
  for (const rule of rules) {
    for (const group of rule.groups) {
      for (const term of group.terms) {
        if (!isPredicate(term) || term.value.includes('@')) continue
        // `forwarded-to:` takes one address, never a pattern; the parser refuses a wildcard.
        const expects =
          term.key === 'forwarded-to'
            ? 'a full address'
            : ADDRESS_KEYS.includes(term.key)
              ? 'an address or `*@domain`'
              : ''
        if (!expects) continue
        findings.push({
          severity: 'warning',
          code: 'malformed-address',
          line: rule.line,
          message: `\`${renderGroup(group)}\` — \`${term.key}:\` expects ${expects}; "${term.value}" has no \`@\` and will never match`,
          source: rule.source
        })
      }
    }
  }
}

const checkFolders = (rules: readonly Rule[], known: readonly string[], findings: LintFinding[]): void => {
  const normalised = new Set(known.map((f) => f.toLowerCase()))
  for (const rule of rules) {
    for (const action of rule.actions) {
      if (action.kind !== 'move' || isThreadTarget(action)) continue
      const target = resolveMoveTarget(action)
      if (normalised.has(target.toLowerCase())) continue
      findings.push({
        severity: 'error',
        code: 'unknown-folder',
        line: rule.line,
        message: `move target "${target}" is not among the ${known.length} known folders`,
        source: rule.source
      })
    }
  }
}

/**
 * `move:@thread` names the folder a filed sibling sits in, so it is defined
 * only when `thread:filed` holds. Every OR-arm that can fire the rule must test
 * it — un-negated — or a message could reach the action with nowhere to go.
 */
const checkThreadTargets = (rules: readonly Rule[], findings: LintFinding[]): void => {
  for (const rule of rules) {
    if (!rule.actions.some(isThreadTarget)) continue
    for (const group of rule.groups) {
      const tested = group.terms.some((term) => isPredicate(term) && term.key === 'thread' && !term.negated)
      if (tested) continue
      findings.push({
        severity: 'error',
        code: 'thread-target-without-thread',
        line: rule.line,
        message: `\`${renderGroup(group)}\` — \`move:${THREAD_TARGET}\` needs \`thread:filed\` in the same group, or the target is undefined`,
        source: rule.source
      })
    }
  }
}

/**
 * Every `save-attachments:` target must name a destination the note declares.
 *
 * Both halves live in the same file now, so this is a within-note consistency
 * check: a typo in either the rule or the declaration is caught before a run.
 */
const checkDestinations = (
  rules: readonly Rule[],
  declared: readonly DestinationDecl[],
  findings: LintFinding[]
): void => {
  const names = new Set(declared.map((decl) => decl.name.toLowerCase()))
  for (const rule of rules) {
    for (const action of rule.actions) {
      if (action.kind !== 'save-attachments') continue
      const target = String(action.value)
      if (names.has(target.toLowerCase())) continue
      findings.push({
        severity: 'error',
        code: 'unknown-destination',
        line: rule.line,
        message:
          names.size === 0
            ? `save-attachments target "${target}" but the note declares no destinations block`
            : `save-attachments target "${target}" is not declared (declared: ${[...names].sort().join(', ')})`,
        source: rule.source
      })
    }
  }
}

/**
 * Every declared path must sit inside the roots the server permits.
 *
 * This is where the note's authority ends. A destination may point anywhere
 * within the permitted area, so which folder the bookkeeping process reads is
 * the note's decision; it may not point outside it, so editing the note is not
 * a way to write anywhere the process can reach. Lexical here, re-checked
 * through `realpath` before any write.
 */
const checkDeclaredDestinations = (
  declared: readonly DestinationDecl[],
  roots: readonly string[],
  findings: LintFinding[]
): void => {
  for (const decl of declared) {
    if (roots.length === 0) {
      findings.push({
        severity: 'error',
        code: 'destination-outside-roots',
        line: decl.line,
        message: `destination "${decl.name}" cannot be used — the server has no attachment roots configured`,
        source: decl.source
      })
      continue
    }
    if (withinRootsLexically(roots, decl.path)) continue
    findings.push({
      severity: 'error',
      code: 'destination-outside-roots',
      line: decl.line,
      message: `destination "${decl.name}" resolves outside the ${roots.length} permitted attachment root(s): ${roots.join(', ')}`,
      source: decl.source
    })
  }
}

/**
 * Outside `_TRIAGE` the engine allows only `move:`, so a rule that names such a
 * folder by full path and asks for anything else could never run as written.
 * Caught here so the author sees it before a pass refuses message by message.
 */
const checkOutsideTriage = (rules: readonly Rule[], findings: LintFinding[]): void => {
  for (const rule of rules) {
    const refused = actionsRefusedOutsideTriage(rule.actions)
    if (refused.length === 0) continue
    const outside = rule.groups
      .flatMap((group) => group.terms)
      .filter(
        (term): term is PredicateTerm =>
          isPredicate(term) && term.key === 'folder' && !term.negated && !isTriagePath(resolveFolderTerm(term.value))
      )
      .map((term) => resolveFolderTerm(term.value))
    if (outside.length === 0) continue
    findings.push({
      severity: 'error',
      code: 'outside-triage-action',
      line: rule.line,
      message: `"${outside[0]}" is outside _TRIAGE, where the engine allows only move: — not ${refused.map(renderAction).join(', ')}`,
      source: rule.source
    })
  }
}

/** Every category name a rule spells — its `tag:`/`untag:` values and `category:` tests — in rule order. */
const categoryNamesIn = (rule: Rule): string[] => [
  ...rule.groups.flatMap((group) =>
    group.terms
      .filter((term) => isPredicate(term) && term.key === 'category')
      .map((term) => (term as PredicateTerm).value)
  ),
  ...rule.actions
    .filter((action) => action.kind === 'tag' || action.kind === 'untag')
    .map((action) => String(action.value))
]

/** `category:` prefixes (`HNR/*`) a rule tests, without the `*`. A `tag:` value is a name, never a prefix. */
const categoryPrefixesIn = (rule: Rule): Set<string> =>
  new Set(
    rule.groups.flatMap((group) =>
      group.terms
        .filter((term) => isPredicate(term) && term.key === 'category' && term.value.endsWith('*'))
        .map((term) => (term as PredicateTerm).value)
    )
  )

/**
 * Once the note declares a ```categories block, every name a rule spells must
 * be in it. A typo in `untag:` would otherwise leave the category on every
 * message forever, and one in `category:` would make a shield rule silently
 * never fire. A name that differs only in case still matches — Outlook
 * compares categories that way — but is reported, so the note spells each
 * category one way.
 */
const checkCategories = (rules: readonly Rule[], declared: readonly CategoryDecl[], findings: LintFinding[]): void => {
  const byLower = new Map(declared.map((decl) => [decl.name.toLowerCase(), decl.name]))
  for (const rule of rules) {
    const prefixes = categoryPrefixesIn(rule)
    for (const name of new Set(categoryNamesIn(rule))) {
      // A prefix is declared when it covers at least one declared name.
      if (prefixes.has(name)) {
        const prefix = name.slice(0, -1).toLowerCase()
        if (declared.some((decl) => decl.name.toLowerCase().startsWith(prefix))) continue
        findings.push({
          severity: 'error',
          code: 'unknown-category',
          line: rule.line,
          message: `category prefix "${name}" covers no category declared in the categories block`,
          source: rule.source
        })
        continue
      }
      const spelled = byLower.get(name.toLowerCase())
      if (spelled === undefined)
        findings.push({
          severity: 'error',
          code: 'unknown-category',
          line: rule.line,
          message: `category "${name}" is not declared in the categories block (declared: ${declared.map((decl) => decl.name).join(', ') || 'none'})`,
          source: rule.source
        })
      else if (spelled !== name)
        findings.push({
          severity: 'warning',
          code: 'category-case',
          line: rule.line,
          message: `category "${name}" is declared as "${spelled}" — it still matches, but spell it one way`,
          source: rule.source
        })
    }
  }
}

/**
 * Without a ```categories block names go unchecked, which is safe for `tag:`
 * alone — a misspelt tag is visible on the message. A rule that reads or
 * removes a category is not: a typo makes it silently do nothing. So the first
 * such rule earns one warning recommending the block, and `tag:`-only notes
 * stay quiet.
 */
const checkUndeclaredCategories = (blocks: readonly RuleBlock[], findings: LintFinding[]): void => {
  const reader = blocks
    .flatMap((block) => block.rules)
    .find(
      (rule) =>
        rule.actions.some((action) => action.kind === 'untag') ||
        rule.groups.some((group) => group.terms.some((term) => isPredicate(term) && term.key === 'category'))
    )
  if (!reader) return
  findings.push({
    severity: 'warning',
    code: 'undeclared-categories',
    line: reader.line,
    message:
      'rules test or remove categories but the note declares no categories block — add one so a misspelt name is caught',
    source: reader.source
  })
}

/** Run every static check over a parsed rule source. Findings are ordered by line. */
export const lintRules = (parsed: ParseResult, options: LintOptions = {}): LintFinding[] => {
  const findings: LintFinding[] = parsed.errors.map((error) => ({
    severity: 'error' as const,
    code: 'parse-error',
    line: error.line,
    message: error.message,
    ...(error.source === undefined ? {} : { source: error.source })
  }))

  const requireFallbackIn = options.requireFallbackIn ?? ['inbound']

  for (const block of parsed.blocks) {
    if (requireFallbackIn.includes(block.label)) checkFallback(block, findings)
    checkDuplicates(block.rules, findings)
    checkShadowing(block.rules, findings)
    checkBroadCollisions(block.rules, findings)
    checkPartyConsolidation(block.rules, findings)
    checkAddressPatterns(block.rules, findings)
    checkThreadTargets(block.rules, findings)
    checkOutsideTriage(block.rules, findings)
    if (options.knownFolders) checkFolders(block.rules, options.knownFolders, findings)
    checkDestinations(block.rules, parsed.destinations, findings)
    if (parsed.categories) checkCategories(block.rules, parsed.categories, findings)
  }
  if (!parsed.categories) checkUndeclaredCategories(parsed.blocks, findings)

  if (options.attachmentRoots) checkDeclaredDestinations(parsed.destinations, options.attachmentRoots, findings)

  return findings.sort((a, b) => a.line - b.line)
}
