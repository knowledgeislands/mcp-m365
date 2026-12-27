/**
 * Mail-folder concern — library-usable implementation behind the
 * `m365_email_folder*` / `m365_email_messages_move` tools.
 */
export { handleCreateFolder } from './create.js'
export { handleDeleteFolder } from './delete.js'
export {
  fetchFoldersRecursive,
  getAllFolders,
  getFolderIdByName,
  resolveFolderPath,
  WELL_KNOWN_FOLDERS
} from './folder-utils.js'
export { type FolderListResult, folderListResultSchema, handleListFolders } from './list.js'
export { handleMoveEmails, MAX_MOVE_MESSAGES } from './move.js'
export { handleRenameFolder } from './rename.js'
export {
  handleCreateSearchFolder,
  handleDeleteSearchFolder,
  handleListSearchFolders,
  SEARCH_FOLDER_WELL_KNOWN,
  searchFolderListResultSchema
} from './search.js'
