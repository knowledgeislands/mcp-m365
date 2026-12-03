import { isThreadTarget, isTriagePath, outsideTriageRefusal, resolveFolderTerm, resolveMoveTarget } from './folders.js'
import { MESSAGE_CLASS_PROPERTY, toEmailRecord } from './message.js'

describe('toEmailRecord', () => {
  const graphMessage = {
    id: 'AAMk123',
    subject: 'Re: Partner sync',
    from: { emailAddress: { name: 'Sam', address: 'Contact@Partner.Example.com' } },
    toRecipients: [{ emailAddress: { address: 'Kris@Example.com' } }],
    ccRecipients: [{ emailAddress: { address: 'other@example.com' } }],
    receivedDateTime: '2026-08-01T09:00:00Z',
    body: { contentType: 'text', content: 'plain body' },
    importance: 'high',
    isRead: false,
    flag: { flagStatus: 'flagged' },
    '@odata.type': '#microsoft.graph.eventMessageRequest',
    singleValueExtendedProperties: [{ id: MESSAGE_CLASS_PROPERTY, value: 'IPM.Schedule.Meeting.Request' }]
  }

  it('normalises every field the matcher can test', () => {
    expect(toEmailRecord(graphMessage)).toEqual({
      id: 'AAMk123',
      subject: 'Re: Partner sync',
      body: 'plain body',
      from: 'contact@partner.example.com',
      to: ['kris@example.com'],
      cc: ['other@example.com'],
      received: '2026-08-01T09:00:00Z',
      importance: 'high',
      isRead: false,
      flag: 'flagged',
      messageClass: 'IPM.Schedule.Meeting.Request',
      odataType: '#microsoft.graph.eventMessageRequest'
    })
  })

  it('carries the conversation id so thread-follow can find siblings', () => {
    expect(toEmailRecord({ ...graphMessage, conversationId: 'conv-1' }).conversationId).toBe('conv-1')
    expect(toEmailRecord(graphMessage).conversationId).toBeUndefined()
  })

  it('carries the categories so category: can test them', () => {
    expect(toEmailRecord({ ...graphMessage, categories: ['Routed: judged', 'Partner'] }).categories).toEqual([
      'Routed: judged',
      'Partner'
    ])
    expect(toEmailRecord({ ...graphMessage, categories: [] }).categories).toEqual([])
    expect(toEmailRecord({ ...graphMessage, categories: 'Partner' }).categories).toBeUndefined()
    expect(toEmailRecord(graphMessage).categories).toBeUndefined()
  })

  it('records the folder for the aged pass', () => {
    expect(toEmailRecord(graphMessage, '_TRIAGE/111 Partner').folder).toBe('_TRIAGE/111 Partner')
  })

  it('carries the last change so idle: can test it', () => {
    expect(toEmailRecord({ ...graphMessage, lastModifiedDateTime: '2026-08-01T00:00:00Z' }).modified).toBe(
      '2026-08-01T00:00:00Z'
    )
    expect(toEmailRecord(graphMessage).modified).toBeUndefined()
  })

  it('converts an HTML body to text so body predicates see prose, not markup', () => {
    const record = toEmailRecord({ body: { contentType: 'html', content: '<p>an update on <b>Lighthouse</b></p>' } })
    expect(record.body).toContain('Lighthouse')
    expect(record.body).not.toContain('<b>')
  })

  it('falls back to the body preview when no body was fetched', () => {
    expect(toEmailRecord({ bodyPreview: 'preview text' }).body).toBe('preview text')
  })

  it.each([
    ['notFlagged', 'unflagged'],
    ['complete', 'complete'],
    ['flagged', 'flagged']
  ])('maps flag status %s', (flagStatus, expected) => {
    expect(toEmailRecord({ flag: { flagStatus } }).flag).toBe(expected)
  })

  it('omits the flag when Graph reports an unrecognised status', () => {
    expect(toEmailRecord({ flag: { flagStatus: 'somethingElse' } }).flag).toBeUndefined()
  })

  it('tolerates a message with nothing on it', () => {
    expect(toEmailRecord({})).toEqual({ subject: '', body: '', from: '', to: [], cc: [], received: '' })
  })

  it('tolerates a null message', () => {
    expect(toEmailRecord(null).subject).toBe('')
  })

  it('ignores recipient collections that are not arrays', () => {
    expect(toEmailRecord({ toRecipients: 'nope' }).to).toEqual([])
  })

  it('drops recipients with no address', () => {
    expect(
      toEmailRecord({ toRecipients: [{ emailAddress: {} }, { emailAddress: { address: 'a@b.com' } }] }).to
    ).toEqual(['a@b.com'])
  })

  it('ignores extended properties that are not the message class', () => {
    expect(
      toEmailRecord({ singleValueExtendedProperties: [{ id: 'String 0x999', value: 'x' }] }).messageClass
    ).toBeUndefined()
  })

  it('ignores an extended property with no value', () => {
    expect(
      toEmailRecord({ singleValueExtendedProperties: [{ id: MESSAGE_CLASS_PROPERTY }] }).messageClass
    ).toBeUndefined()
  })

  it('ignores an extended properties field that is not an array', () => {
    expect(toEmailRecord({ singleValueExtendedProperties: {} }).messageClass).toBeUndefined()
  })

  it('omits isRead when Graph did not report it', () => {
    expect(toEmailRecord({}).isRead).toBeUndefined()
  })
})

describe('resolveMoveTarget', () => {
  it('prefixes a bare folder name with the triage root', () => {
    expect(resolveMoveTarget({ kind: 'move', value: '111 Partner', quoted: false })).toBe('_TRIAGE/111 Partner')
  })

  it('leaves an explicit path alone', () => {
    expect(resolveMoveTarget({ kind: 'move', value: '_ARCHIVE/Success/Partner', quoted: false })).toBe(
      '_ARCHIVE/Success/Partner'
    )
  })

  it('treats a quoted name as an absolute mailbox folder', () => {
    expect(resolveMoveTarget({ kind: 'move', value: 'Junk Email', quoted: true })).toBe('Junk Email')
  })

  it('tolerates a move action with no value', () => {
    expect(resolveMoveTarget({ kind: 'move' })).toBe('_TRIAGE/')
  })
})

describe('isThreadTarget', () => {
  it('recognises the unquoted @thread move target only', () => {
    expect(isThreadTarget({ kind: 'move', value: '@thread', quoted: false })).toBe(true)
    expect(isThreadTarget({ kind: 'move', value: '@thread', quoted: true })).toBe(false)
    expect(isThreadTarget({ kind: 'move', value: '111 Partner', quoted: false })).toBe(false)
    expect(isThreadTarget({ kind: 'tag', value: '@thread' })).toBe(false)
    expect(isThreadTarget({ kind: 'move' })).toBe(false)
  })
})

describe('resolveFolderTerm and isTriagePath', () => {
  it('reads a bare name as a _TRIAGE subfolder, quoted or not, and a value with a / as a full path', () => {
    expect(resolveFolderTerm('981 Delete')).toBe('_TRIAGE/981 Delete')
    expect(resolveFolderTerm(' D12/04 Decide ')).toBe('D12/04 Decide')
    expect(resolveFolderTerm('_TRIAGE/981 Delete')).toBe('_TRIAGE/981 Delete')
  })

  it('knows a path inside _TRIAGE in any case', () => {
    expect(isTriagePath('_triage/981 Delete')).toBe(true)
    expect(isTriagePath('_TRIAGE')).toBe(false)
    expect(isTriagePath('D12/04 Decide')).toBe(false)
  })
})

describe('outsideTriageRefusal', () => {
  const base = { subject: 's', body: '', from: 'a@example.com', to: [], cc: [], received: '' }
  const decide = { ...base, folder: 'D12/04 Decide', isRead: true, flag: 'unflagged' as const }
  const move = { kind: 'move' as const, value: 'D12/10 Deposit' }

  it('does not guard the inbound pass or mail inside _TRIAGE', () => {
    expect(outsideTriageRefusal({ ...base, isRead: false }, [{ kind: 'delete' }])).toBeNull()
    expect(outsideTriageRefusal({ ...base, folder: '981 Delete', isRead: false }, [{ kind: 'delete' }])).toBeNull()
    expect(outsideTriageRefusal({ ...base, folder: '_TRIAGE/981 Delete' }, [{ kind: 'delete' }])).toBeNull()
  })

  it('allows a move of read mail that is unflagged or complete', () => {
    expect(outsideTriageRefusal(decide, [move])).toBeNull()
    expect(outsideTriageRefusal({ ...decide, flag: 'complete' }, [move, { kind: 'suggest' }])).toBeNull()
  })

  it('refuses unread mail, mail with no read state, and flagged mail', () => {
    expect(outsideTriageRefusal({ ...decide, isRead: false }, [move])).toMatch(/^unread/)
    const { isRead: _unknown, ...noReadState } = decide
    expect(outsideTriageRefusal(noReadState, [move])).toMatch(/^unread/)
    expect(outsideTriageRefusal({ ...decide, flag: 'flagged' }, [move])).toMatch(/^flagged/)
  })

  it('refuses every action but a move', () => {
    expect(outsideTriageRefusal(decide, [move, { kind: 'mark', value: 'read' }, { kind: 'untag', value: 'X' }])).toBe(
      'only move: is allowed outside _TRIAGE, not mark, untag'
    )
    expect(outsideTriageRefusal(decide, [{ kind: 'delete' }])).toBe('only move: is allowed outside _TRIAGE, not delete')
  })
})
