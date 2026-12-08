import { Printer, X } from 'lucide-react';
import type { SchoolInfo, TransactionItem } from '../types/sitab';
import { formatDateId, formatDateTimeId, formatRupiah } from '../utils/format';
import { SitabLogo } from './SitabLogo';

interface ReceiptModalProps {
  transaction: TransactionItem | null;
  saldoSetelah?: number | null;
  school: SchoolInfo;
  onClose: () => void;
}

export function ReceiptModal({ transaction, saldoSetelah, school, onClose }: ReceiptModalProps) {
  if (!transaction) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="no-print flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <h3 className="text-sm font-bold text-[#0B1F3A]">Bukti Transaksi Tabungan</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-200/70"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between border-b border-slate-200 pb-4">
            <SitabLogo
              size={42}
              variant="dark"
              showText={false}
              logoUrl={school.logoUrl}
              schoolName={school.namaSekolah}
            />
            <div className="text-right">
              <div className="text-sm font-extrabold text-[#0B1F3A]">{school.namaSekolah}</div>
              <div className="text-xs text-slate-500">{school.alamatSekolah}</div>
              <div className="text-[11px] font-mono text-slate-500 mt-1">{transaction.TRANSAKSI_ID}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-y-2 text-xs">
            <span className="text-slate-500">Tanggal Transaksi</span>
            <span className="text-right font-semibold text-slate-900">
              {formatDateId(transaction.TANGGAL_TRANSAKSI)} ({transaction.SESI})
            </span>

            <span className="text-slate-500">Nama Siswa</span>
            <span className="text-right font-bold text-[#0B1F3A]">{transaction.NAMA_SISWA}</span>

            <span className="text-slate-500">Kelas</span>
            <span className="text-right font-semibold text-slate-900">Kelas {transaction.KELAS_NAMA}</span>

            <span className="text-slate-500">Jenis Transaksi</span>
            <span className="text-right font-semibold text-slate-900">{transaction.JENIS_TRANSAKSI}</span>

            <span className="text-slate-500">Petugas Pengimput</span>
            <span className="text-right font-medium text-slate-800">{transaction.PENGIMPUT_LABEL}</span>
          </div>

          <div className="border-t border-b border-dashed border-slate-300 py-3 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-600">Tabungan Wajib</span>
              <span className="font-mono num-tabular font-medium text-slate-900">
                {formatRupiah(transaction.TABUNGAN_WAJIB)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Tabungan Reguler</span>
              <span className="font-mono num-tabular font-medium text-slate-900">
                {formatRupiah(transaction.TABUNGAN_REGULER)}
              </span>
            </div>
            {transaction.POTONGAN > 0 && (
              <div className="flex justify-between text-amber-700">
                <span>Potongan</span>
                <span className="font-mono num-tabular font-medium">
                  -{formatRupiah(transaction.POTONGAN)}
                </span>
              </div>
            )}
            {transaction.JUMLAH_PENARIKAN > 0 && (
              <div className="flex justify-between text-red-700">
                <span>Penarikan Disetujui</span>
                <span className="font-mono num-tabular font-medium">
                  -{formatRupiah(transaction.JUMLAH_PENARIKAN)}
                </span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-[#0B1F3A]">
              <span>Dampak Saldo</span>
              <span className="font-mono num-tabular">{formatRupiah(transaction.SALDO_DAMPAK)}</span>
            </div>
            {typeof saldoSetelah === 'number' && (
              <div className="flex justify-between text-xs font-semibold text-emerald-700">
                <span>Saldo Akhir Siswa</span>
                <span className="font-mono num-tabular">{formatRupiah(saldoSetelah)}</span>
              </div>
            )}
          </div>

          {transaction.KETERANGAN && (
            <div className="text-xs text-slate-600">
              <span className="font-semibold text-slate-800">Keterangan: </span>
              {transaction.KETERANGAN}
            </div>
          )}

          <div className="pt-2 text-[11px] text-slate-400 flex justify-between">
            <span>Waktu catat: {formatDateTimeId(transaction.TIMESTAMP)}</span>
            <span>Status: {transaction.STATUS}</span>
          </div>
        </div>

        <div className="no-print flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF]"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak Bukti
          </button>
        </div>
      </div>
    </div>
  );
}
