import Papa from 'papaparse';
import * as XLSX from 'xlsx';

const REQUIRED_HEADERS = ['student_name', 'class_name', 'subjects'];

function normalizeHeader(header) {
  return String(header || '').replace(/^\\uFEFF/, '').trim().toLowerCase().replace(/[\\s-]+/g, '_');
}

function validateHeaders(headers) {
  const normalized = (headers || []).map(normalizeHeader);
  const missing = REQUIRED_HEADERS.filter((name) => !normalized.includes(name));
  if (missing.length) {
    throw new Error(`Missing required CSV column(s): ${missing.join(', ')}. Required columns are student_name, class_name and subjects.`);
  }
  if (new Set(normalized).size !== normalized.length) {
    throw new Error('The file contains duplicate column headers after normalization.');
  }
}

export async function parseStudentSpreadsheet(file) {
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'xlsx' || ext === 'xls') {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!firstSheet) throw new Error('The workbook does not contain a readable worksheet.');
    const matrix = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
    validateHeaders(matrix[0] || []);
    return XLSX.utils.sheet_to_json(firstSheet, { defval: '' }).map((row) => Object.fromEntries(
      Object.entries(row).map(([key, value]) => [normalizeHeader(key), value])
    ));
  }

  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: normalizeHeader,
      complete: (results) => {
        try {
          if (results.errors?.length) throw new Error(results.errors.map((e) => e.message).join('; '));
          validateHeaders(results.meta?.fields || []);
          resolve(results.data || []);
        } catch (error) {
          reject(error);
        }
      },
      error: (err) => reject(err),
    });
  });
}

export const parseStudentCSV = parseStudentSpreadsheet;

export function downloadCSVTemplate() {
  const headers = 'student_name,class_name,subjects\\n';
  const sample = '"Chinedu Emeka Okafor",JSS 1,"English Studies; Mathematics; Basic Science"\\n';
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
