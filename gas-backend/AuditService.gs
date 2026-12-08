/**
 * AuditService.gs: Pencatatan seluruh aktivitas sensitif ke sheet AUDIT_LOG
 */

function writeAuditLog(userId, username, aktivitas, modul, referensi, keterangan) {
  var entry = {
    LOG_ID: sitabGenerateId('LOG'),
    TIMESTAMP: sitabNowIso(),
    USER_ID: userId || 'SYSTEM',
    USERNAME: username || 'SYSTEM',
    AKTIVITAS: aktivitas,
    MODUL: modul,
    REFERENSI: referensi || '',
    KETERANGAN: keterangan || ''
  };
  appendSheetObject(SITAB_CONFIG.SHEETS.AUDIT_LOG, entry);
  return entry;
}

function getAuditLogsGas(user, limit) {
  assertRole(user, ['ADMIN']);
  var rows = readSheetObjects(SITAB_CONFIG.SHEETS.AUDIT_LOG);
  rows.reverse();
  return rows.slice(0, Math.min(limit || 200, 500));
}
