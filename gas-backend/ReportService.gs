/**
 * ReportService.gs: 5 Laporan resmi SITAB sesuai struktur Excel lama MI Muslimat NU
 * (Rekapan Harian, Data Urut Tgl Nabung, Rekapan Bulanan Okt-Jun, Rekapan Siswa Bulanan, Laporan Individu)
 */

function getScopedActiveTransactionsGas(user, filter) {
  var allowed = getAccessibleStudentIdMapGas(user);
  var txs = readSheetObjects(SITAB_CONFIG.SHEETS.TRANSAKSI);
  return txs.filter(function(tx) {
    if (tx.STATUS !== 'AKTIF') return false;
    if (allowed && !allowed[tx.SISWA_ID]) return false;
    if (filter.kelasId && tx.KELAS_ID !== filter.kelasId) return false;
    if (filter.siswaId && tx.SISWA_ID !== filter.siswaId) return false;
    var tgl = String(tx.TANGGAL_TRANSAKSI).slice(0, 10);
    if (filter.dateFrom && tgl < filter.dateFrom) return false;
    if (filter.dateTo && tgl > filter.dateTo) return false;
    return true;
  });
}

function getDailyReportGas(user, filter) {
  var txs = getScopedActiveTransactionsGas(user, filter || {});
  var grouped = {};
  txs.forEach(function(tx) {
    var tgl = String(tx.TANGGAL_TRANSAKSI).slice(0, 10);
    if (!grouped[tgl]) {
      grouped[tgl] = { tanggal: tgl, jumlahTransaksi: 0, wajib: 0, reguler: 0, potongan: 0, penarikan: 0, saldoNetto: 0 };
    }
    grouped[tgl].jumlahTransaksi += 1;
    grouped[tgl].wajib += Number(tx.TABUNGAN_WAJIB) || 0;
    grouped[tgl].reguler += Number(tx.TABUNGAN_REGULER) || 0;
    grouped[tgl].potongan += Number(tx.POTONGAN) || 0;
    grouped[tgl].penarikan += Number(tx.JUMLAH_PENARIKAN) || 0;
    grouped[tgl].saldoNetto += Number(tx.SALDO_DAMPAK) || 0;
  });
  return Object.keys(grouped).sort().reverse().map(function(k) { return grouped[k]; });
}

function getMonthlyReportGas(user, filter) {
  var months = ['10', '11', '12', '01', '02', '03', '04', '05', '06'];
  var labels = {
    '10': 'Oktober', '11': 'November', '12': 'Desember', '01': 'Januari',
    '02': 'Februari', '03': 'Maret', '04': 'April', '05': 'Mei', '06': 'Juni'
  };
  var buckets = {};
  months.forEach(function(m) {
    buckets[m] = { monthKey: m, label: labels[m], wajib: 0, reguler: 0, potongan: 0, penarikan: 0, pagiNetto: 0, siangNetto: 0, saldoNetto: 0 };
  });

  var txs = getScopedActiveTransactionsGas(user, filter || {});
  txs.forEach(function(tx) {
    var mm = String(tx.TANGGAL_TRANSAKSI).slice(5, 7);
    if (!buckets[mm]) {
      buckets[mm] = { monthKey: mm, label: 'Bulan ' + mm, wajib: 0, reguler: 0, potongan: 0, penarikan: 0, pagiNetto: 0, siangNetto: 0, saldoNetto: 0 };
    }
    var dampak = Number(tx.SALDO_DAMPAK) || 0;
    buckets[mm].wajib += Number(tx.TABUNGAN_WAJIB) || 0;
    buckets[mm].reguler += Number(tx.TABUNGAN_REGULER) || 0;
    buckets[mm].potongan += Number(tx.POTONGAN) || 0;
    buckets[mm].penarikan += Number(tx.JUMLAH_PENARIKAN) || 0;
    buckets[mm].saldoNetto += dampak;
    if (tx.SESI === 'SIANG') buckets[mm].siangNetto += dampak;
    else buckets[mm].pagiNetto += dampak;
  });

  return months.map(function(m) { return buckets[m]; });
}
