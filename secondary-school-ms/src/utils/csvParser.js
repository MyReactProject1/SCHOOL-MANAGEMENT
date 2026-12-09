import Papa from 'papaparse';
import * as XLSX from 'xlsx';

export async function parseStudentSpreadsheet(file) {
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'xlsx' || ext === 'xls') {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    return XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
  }

  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => resolve(results.data || []),
      error: (err) => reject(err),
    });
  });
}

export const parseStudentCSV = parseStudentSpreadsheet;

export function downloadCSVTemplate() {
  const headers =
    'admission_number,exam_number,first_name,middle_name,last_name,gender,date_of_birth,email,phone,address,guardian_name,guardian_phone,class_name\n';
  const sample =
    'HMS/2026/001,EXM/2026/001,Chinedu,Emeka,Okafor,Male,2012-05-14,chinedu@student.edu.ng,+2348011112222,"15 Admiralty Way, Lekki",Mr. Emeka Okafor,+2348012345678,JSS 1\n';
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
