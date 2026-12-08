/**
 * BackupService.gs: Backup otomatis & manual Google Spreadsheet ke folder Google Drive
 */

function getOrCreateBackupFolder() {
  var folders = DriveApp.getFoldersByName(SITAB_CONFIG.BACKUP_FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(SITAB_CONFIG.BACKUP_FOLDER_NAME);
}

function createDriveBackupGas(actor, notes) {
  if (actor) assertRole(actor, ['ADMIN']);
  var ss = getSpreadsheet();
  var folder = getOrCreateBackupFolder();
  var stamp = Utilities.formatDate(new Date(), SITAB_CONFIG.TIMEZONE, 'yyyyMMdd_HHmmss');
  var copyName = 'BACKUP_SITAB_' + stamp;
  var file = DriveApp.getFileById(ss.getId()).makeCopy(copyName, folder);

  if (actor) {
    writeAuditLog(actor.USER_ID, actor.USERNAME, 'BUAT_BACKUP_DRIVE', 'BACKUP', file.getId(), notes || copyName);
  }
  return {
    backupId: file.getId(),
    fileName: file.getName(),
    url: file.getUrl(),
    createdAt: sitabNowIso()
  };
}

/**
 * Pasang fungsi scheduledDailyBackup() di menu Triggers Apps Script (harian pukul 23:00 WIB)
 */
function scheduledDailyBackup() {
  return createDriveBackupGas(null, 'Backup otomatis harian SITAB');
}
