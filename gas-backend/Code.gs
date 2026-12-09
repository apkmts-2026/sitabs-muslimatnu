/**
 * Code.gs: Entry point Google Apps Script Web App (doGet & doPost)
 * Semua validasi token dan hak akses peran (RBAC) wajib dieksekusi di backend.
 */

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'health';
  if (action === 'health') {
    return jsonResponse({
      status: 'ok',
      app: SITAB_CONFIG.APP_NAME,
      timezone: SITAB_CONFIG.TIMEZONE,
      timestamp: sitabNowIso()
    });
  }
  return jsonResponse({ error: 'Gunakan metode POST untuk akses API SITAB.' });
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents || '{}');
    var action = body.action || '';
    var token = body.token || '';
    var payload = body.payload || {};

    if (action === 'auth.login') {
      return jsonResponse(authLogin(payload.username, payload.password));
    }
    if (action === 'auth.bootstrapAdmin') {
      return jsonResponse(bootstrapFirstAdmin(payload));
    }

    // Semua endpoint di bawah wajib terautentikasi
    var actor = verifyGasSession(token);
    if (String(actor.MUST_CHANGE_PASSWORD).toUpperCase() === 'TRUE' && action !== 'auth.changePassword') {
      throw new Error('403: Anda wajib mengganti password awal sebelum mengakses data SITAB.');
    }

    switch (action) {
      case 'auth.changePassword':
        return jsonResponse(changePasswordGas(actor, payload.currentPassword, payload.newPassword));
      case 'students.list':
        return jsonResponse({ students: listStudentsGas(actor, payload.kelasId) });
      case 'students.create':
        return jsonResponse({ student: createStudentGas(actor, payload) });
      case 'users.list':
        return jsonResponse({ users: listUsersGas(actor) });
      case 'users.create':
        return jsonResponse({ user: createUserGas(actor, payload) });
      case 'transactions.create':
        return jsonResponse(createTransactionGas(actor, payload));
      case 'transactions.cancel':
        return jsonResponse(cancelTransactionGas(actor, payload.transaksiId, payload.alasan));
      case 'withdrawals.request':
        return jsonResponse({ withdrawal: requestWithdrawalGas(actor, payload) });
      case 'withdrawals.decision':
        return jsonResponse(decideWithdrawalGas(actor, payload.pengajuanId, payload.decision, payload.catatanAdmin));
      case 'reports.daily':
        return jsonResponse({ rows: getDailyReportGas(actor, payload) });
      case 'reports.monthly':
        return jsonResponse({ rows: getMonthlyReportGas(actor, payload) });
      case 'migration.import':
        return jsonResponse(importLegacyMatrixGas(actor, payload.matrix, payload.sourceName));
      case 'backup.create':
        return jsonResponse(createDriveBackupGas(actor, payload.notes));
      case 'audit.list':
        return jsonResponse({ logs: getAuditLogsGas(actor, payload.limit) });
      default:
        return jsonResponse({ error: 'Action tidak dikenali: ' + action });
    }
  } catch (err) {
    return jsonResponse({ error: err && err.message ? err.message : String(err) });
  }
}
