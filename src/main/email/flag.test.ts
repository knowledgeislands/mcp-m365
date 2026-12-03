import { EMAIL_DETAIL_FIELDS, EMAIL_SELECT_FIELDS } from '../../config/index.js'
import { emailItemSchema, flagMarker, flagStatusOf } from './flag.js'
import { emailListResultSchema } from './list.js'
import { emailSearchResultSchema } from './search.js'

describe('message flag state', () => {
  it('is selected by the list, search and read tools', () => {
    expect(EMAIL_SELECT_FIELDS.split(',')).toContain('flag')
    expect(EMAIL_DETAIL_FIELDS.split(',')).toContain('flag')
  })

  it("reads Graph's flagStatus, and nothing when Graph sent none", () => {
    expect(flagStatusOf({ flag: { flagStatus: 'flagged' } })).toBe('flagged')
    expect(flagStatusOf({ flag: { flagStatus: 'complete' } })).toBe('complete')
    expect(flagStatusOf({ flag: { flagStatus: 'notFlagged' } })).toBe('notFlagged')
    expect(flagStatusOf({ flag: {} })).toBeUndefined()
    expect(flagStatusOf({})).toBeUndefined()
    expect(flagStatusOf(null)).toBeUndefined()
  })

  it('marks flagged and completed mail, and leaves unflagged mail unmarked', () => {
    expect(flagMarker({ flag: { flagStatus: 'flagged' } })).toBe('[FLAGGED] ')
    expect(flagMarker({ flag: { flagStatus: 'complete' } })).toBe('[COMPLETE] ')
    expect(flagMarker({ flag: { flagStatus: 'notFlagged' } })).toBe('')
    expect(flagMarker({})).toBe('')
  })

  it('declares flag on list and search items while keeping them permissive', () => {
    const item = { id: 'm1', subject: 'S', flag: { flagStatus: 'flagged', dueDateTime: { dateTime: 'x' } } }
    expect(emailItemSchema.parse(item)).toEqual(item)
    expect(emailItemSchema.parse({ id: 'm2' })).toEqual({ id: 'm2' })
    expect(emailItemSchema.safeParse({ flag: { flagStatus: 3 } }).success).toBe(false)
    expect(emailListResultSchema.parse({ type: 'email-list', success: true, items: [item] }).items).toEqual([item])
    expect(emailSearchResultSchema.parse({ type: 'email-search', success: true, items: [item] }).items).toEqual([item])
  })
})
