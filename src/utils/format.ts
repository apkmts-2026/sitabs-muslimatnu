import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function formatRupiah(amount: number | undefined | null): string {
  const value = Number(amount || 0);
  const abs = Math.abs(Math.round(value));
  const formatted = new Intl.NumberFormat('id-ID').format(abs);
  return value < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

export function formatNumber(amount: number | undefined | null): string {
  return new Intl.NumberFormat('id-ID').format(Math.round(Number(amount || 0)));
}

export function formatDateId(isoDate: string | undefined | null): string {
  if (!isoDate) return '-';
  const clean = String(isoDate).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
  ];
  const mIdx = Number(parts[1]) - 1;
  return `${parts[2]} ${months[mIdx] || parts[1]} ${parts[0]}`;
}

export function formatDateTimeId(iso: string | undefined | null): string {
  if (!iso) return '-';
  if (iso.includes('T')) {
    const datePart = formatDateId(iso.slice(0, 10));
    const timePart = iso.slice(11, 16);
    return `${datePart}, ${timePart} WIB`;
  }
  return iso;
}

export function todayJakartaYmd(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function roleLabel(role: string): string {
  switch (role) {
    case 'ADMIN':
      return 'Administrator';
    case 'PETUGAS':
      return 'Petugas Tabungan';
    case 'GURU':
      return 'Wali Kelas';
    case 'ORANG_TUA':
      return 'Orang Tua';
    default:
      return role;
  }
}

export function exportRowsToExcel(
  filename: string,
  sheetName: string,
  rows: Record<string, string | number>[]
): void {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportTableToPdf(options: {
  filename: string;
  title: string;
  subtitle: string;
  schoolName: string;
  head: string[];
  body: Array<Array<string | number>>;
  footerSummary?: string[];
  landscape?: boolean;
}): void {
  const doc = new jsPDF({
    orientation: options.landscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(11, 31, 58);
  doc.text(`SITAB - ${options.schoolName}`, 14, 15);

  doc.setFontSize(11);
  doc.text(options.title, 14, 21);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(options.subtitle, 14, 26);

  autoTable(doc, {
    startY: 31,
    head: [options.head],
    body: options.body,
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: { fillColor: [11, 31, 58], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14 },
  });

  if (options.footerSummary && options.footerSummary.length > 0) {
    const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 40;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    let y = finalY + 8;
    for (const line of options.footerSummary) {
      doc.text(line, 14, y);
      y += 5;
    }
  }

  doc.save(options.filename.endsWith('.pdf') ? options.filename : `${options.filename}.pdf`);
}
