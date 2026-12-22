import Papa from 'papaparse';
import * as XLSX from 'xlsx';

export async function parseStudentSpreadsheet(file) {
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'xlsx' || ext === 'xls') {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    return XLSX.utils.sheet_to_json(firstSheet, { defval: '' }).map((row) => Object.fromEntries(
      Object.entries(row).map(([key, value]) => [String(key || '').replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[\s-]+/g, '_'), value])
    ));
  }

  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header) => String(header || '').replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[\s-]+/g, '_'),
      complete: (results) => {
        if (results.errors?.length) reject(new Error(results.errors.map((e) => e.message).join('; ')));
        else resolve(results.data || []);
      },
      error: (err) => reject(err),
    });
  });
}

export const parseStudentCSV = parseStudentSpreadsheet;

export function downloadCSVTemplate() {
  const headers = 'student_name,class_name,subjects,gender,exam_number\n';
  const sample = '"Chinedu Emeka Okafor",JSS 1,Mathematics; English; Basic Science,Male,EXM/2026/001\n';
  const blob = new Blob([headers + sample], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'student_bulk_registration_template.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
