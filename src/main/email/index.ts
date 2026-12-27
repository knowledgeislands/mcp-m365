/**
 * Email concern — library-usable implementation behind the `m365_email_*`
 * message tools. The thin `tools/email` layer validates args and maps these
 * results/errors to MCP envelopes; nothing here prints or reads ambient state.
 */

export {
  attachmentGetResultSchema,
  attachmentListResultSchema,
  handleGetAttachment,
  handleListAttachments,
  inlineAttachmentsSchema
} from './attachments.js'
export {
  CATEGORY_COLOURS,
  handleCategoriseMessages,
  handleCreateCategory,
  handleListCategories,
  handleUpdateCategory,
  nextCategories
} from './categorise.js'
export { handleDeleteEmail } from './delete.js'
export { DELTA_SELECT_FIELDS, deltaResultSchema, handleMessagesDelta } from './delta.js'
export { handleDraftEmail } from './draft.js'
export { handleDraftAction } from './draft-actions.js'
export { emailItemSchema, flagMarker, flagStatusOf } from './flag.js'
export {
  fetchFoldersRecursive,
  getAllFolders,
  getFolderIdByName,
  resolveFolderPath,
  WELL_KNOWN_FOLDERS
} from './folder-utils.js'
export { type EmailListResult, emailListResultSchema, handleListEmails } from './list.js'
export { handleMarkAsRead } from './mark-as-read.js'
export { handleReadEmail } from './read.js'
export { type EmailSearchResult, emailSearchResultSchema, handleSearchEmails } from './search.js'
export {
  countByDomain,
  domainOf,
  handleCountSenderDomains,
  hasMatchingHeader,
  headerNeedles,
  senderDomainsResultSchema
} from './sender-domains.js'
