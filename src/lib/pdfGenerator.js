import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { formatNaira, formatDate } from '../utils/formatters';

export function generateReportCardPDF({
  school,
  branding,
  student,
  session,
  term,
  results = [],
  remarks = {},
  attendanceSummary = null,
}) {
  const doc = new jsPDF();
  const primary = branding?.primary_color || '#1e3a8a';
  const template = branding?.report_card_template || {};

  doc.setFillColor(primary);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor('#ffffff');
  doc.setFontSize(16);
  doc.text((school?.school_name || 'SECONDARY SCHOOL').toUpperCase(), 105, 13, { align: 'center' });
  doc.setFontSize(9.5);
  doc.text(school?.motto || '', 105, 20, { align: 'center' });
  doc.setFontSize(8.5);
  doc.text(
    `${school?.address || ''} | Tel: ${school?.phone || ''} | ${school?.email || ''}`,
    105,
    27,
    { align: 'center' }
  );

  doc.setTextColor('#0f172a');
  doc.setFontSize(12);
  doc.text(template.heading || 'TERMLY ACADEMIC REPORT CARD', 105, 43, { align: 'center' });

  doc.setFontSize(9.5);
  doc.text(`Student Name: ${student.first_name} ${student.middle_name || ''} ${student.last_name}`.replace(/\s+/g, ' '), 14, 52);
  doc.text(`Admission No: ${student.admission_number || '—'}`, 14, 58);
  doc.text(`Exam No: ${student.exam_number || '—'}`, 14, 64);
  doc.text(`Class: ${student.class_name || student.classes?.name || '—'}`, 14, 70);

  doc.text(`Academic Session: ${session?.name || '—'}`, 125, 52);
  doc.text(`Term: ${term?.name || '—'}`, 125, 58);
  doc.text(`Next Term Begins: ${school?.next_term_resumption ? formatDate(school.next_term_resumption) : 'TBA'}`, 125, 64);
  doc.text(`Date Issued: ${formatDate(new Date())}`, 125, 70);

  const totalObtained = results.reduce((sum, r) => sum + Number(r.total_score || 0), 0);
  const average = results.length > 0 ? (totalObtained / results.length).toFixed(2) : '0.00';

  const tableRows = results.map((r, idx) => [
    idx + 1,
    r.subject_name || '—',
    r.ca_total ?? 0,
    r.exam_score ?? 0,
    r.total_score ?? 0,
    r.grade || '-',
    r.remark || '-',
  ]);

  doc.autoTable({
    startY: 77,
    head: [['#', 'Subject', 'CA Total', 'Exam', 'Total (100)', 'Grade', 'Remark']],
    body: tableRows,
    theme: 'grid',
    headStyles: { fillColor: primary },
    styles: { fontSize: 9 },
  });

  let finalY = doc.lastAutoTable.finalY + 10;
  doc.setFontSize(10);
  doc.text(`Total Score: ${totalObtained.toFixed(1)}   |   Student Average: ${average}%   |   Subjects Offered: ${results.length}`, 14, finalY);

  if (template.showAttendance !== false && attendanceSummary) {
    finalY += 7;
    doc.text(
      `Attendance: Present ${attendanceSummary.present || 0} days | Absent ${attendanceSummary.absent || 0} days | Late ${attendanceSummary.late || 0} days (${attendanceSummary.percentage || 0}%)`,
      14,
      finalY
    );
  }

  if (template.showRemarks !== false) {
    finalY += 10;
    doc.text(`Class Teacher's Remark: ${remarks?.teacher_remark || 'Satisfactory performance.'}`, 14, finalY);
    finalY += 7;
    doc.text(`Principal's Remark: ${remarks?.principal_remark || 'Keep up the good effort.'}`, 14, finalY);
  }

  finalY += 16;
  doc.setFontSize(9);
  if (template.showSignature !== false) {
    doc.text(`Principal: ${school?.principal_name || 'Authorized Signatory'}`, 14, finalY);
    doc.line(14, finalY - 4, 75, finalY - 4);
  }
  if (template.showStamp !== false) {
    doc.text('Official School Stamp & Date', 135, finalY);
    doc.line(135, finalY - 4, 195, finalY - 4);
  }

  doc.save(`${student.admission_number || 'Student'}_Report_Card.pdf`);
}

export function generateReceiptPDF({ school, branding, payment, student, invoice }) {
  const doc = new jsPDF();
  const primary = branding?.primary_color || '#1e3a8a';

  doc.setFillColor(primary);
  doc.rect(0, 0, 210, 30, 'F');
  doc.setTextColor('#ffffff');
  doc.setFontSize(15);
  doc.text((school?.school_name || 'SECONDARY SCHOOL').toUpperCase(), 105, 13, { align: 'center' });
  doc.setFontSize(9);
  doc.text(`${school?.address || ''} | ${school?.phone || ''}`, 105, 20, { align: 'center' });
  doc.setFontSize(10);
  doc.text('OFFICIAL SCHOOL FEES PAYMENT RECEIPT', 105, 27, { align: 'center' });

  doc.setTextColor('#0f172a');
  doc.setFontSize(10);
  doc.text(`Receipt Number: ${payment.receipt_number}`, 14, 42);
  doc.text(`Transaction Ref: ${payment.reference || payment.receipt_number}`, 14, 49);
  doc.text(`Payment Date: ${formatDate(payment.payment_date)}`, 14, 56);

  doc.text(`Student Name: ${student?.first_name || ''} ${student?.last_name || ''}`, 115, 42);
  doc.text(`Admission No: ${student?.admission_number || '—'}`, 115, 49);
  doc.text(`Invoice No: ${invoice?.invoice_number || '—'}`, 115, 56);

  doc.autoTable({
    startY: 66,
    head: [['Description', 'Payment Method', 'Reference', 'Amount Paid']],
    body: [
      [
        'School Fees & Levies Payment',
        String(payment.payment_method || '').replace('_', ' ').toUpperCase(),
        payment.reference || 'N/A',
        formatNaira(payment.amount),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: primary },
  });

  const finalY = doc.lastAutoTable.finalY + 14;
  const totalBill = Number(invoice?.total_amount || 0);
  const totalPaid = Number(invoice?.amount_paid || 0);
  const balance = Math.max(0, totalBill - totalPaid);

  doc.text(`Total Termly Invoice: ${formatNaira(totalBill)}`, 14, finalY);
  doc.text(`Cumulative Amount Paid: ${formatNaira(totalPaid)}`, 14, finalY + 7);
  doc.setFont(undefined, 'bold');
  doc.text(`Outstanding Balance: ${formatNaira(balance)}`, 14, finalY + 14);
  doc.setFont(undefined, 'normal');

  doc.text('Bursar / Authorized Signature', 135, finalY + 28);
  doc.line(135, finalY + 24, 195, finalY + 24);

  doc.save(`${payment.receipt_number}_Receipt.pdf`);
}

export function generatePayslipPDF({ school, branding, salary, staffProfile }) {
  const doc = new jsPDF();
  const primary = branding?.primary_color || '#1e3a8a';

  doc.setFillColor(primary);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor('#ffffff');
  doc.setFontSize(15);
  doc.text((school?.school_name || 'SECONDARY SCHOOL').toUpperCase(), 105, 13, { align: 'center' });
  doc.setFontSize(9);
  doc.text(`${school?.address || ''} | ${school?.phone || ''}`, 105, 20, { align: 'center' });
  doc.setFontSize(10);
  doc.text('OFFICIAL STAFF SALARY PAYSLIP', 105, 27, { align: 'center' });

  doc.setTextColor('#0f172a');
  doc.setFontSize(10);
  doc.text(`Payslip Ref: ${salary.reference_number}`, 14, 42);
  doc.text(`Pay Period: ${salary.pay_month}`, 14, 49);
  doc.text(`Payment Method: ${String(salary.payment_method || '').replace('_', ' ').toUpperCase()}`, 14, 56);
  doc.text(`Bank / Teller Ref: ${salary.payment_reference || 'N/A'}`, 14, 63);

  doc.text(`Staff Name: ${staffProfile?.full_name || salary.profiles?.full_name || '—'}`, 115, 42);
  doc.text(`Staff ID: ${staffProfile?.staff_id || salary.profiles?.staff_id || '—'}`, 115, 49);
  doc.text(`Designation: ${staffProfile?.designation || salary.profiles?.designation || 'Staff'}`, 115, 56);
  doc.text(`Status: ${salary.status === 'accepted' ? 'ACCEPTED & CONFIRMED' : 'AWAITING STAFF ACCEPTANCE'}`, 115, 63);

  doc.autoTable({
    startY: 73,
    head: [['Earnings & Deductions Description', 'Amount (NGN)']],
    body: [
      ['Basic Monthly Salary', formatNaira(salary.basic_salary)],
      ['Allowances & Bonuses', `+ ${formatNaira(salary.allowances)}`],
      ['Deductions (Tax / Pension / Other)', `- ${formatNaira(salary.deductions)}`],
      ['NET SALARY PAYABLE', formatNaira(salary.net_amount)],
    ],
    theme: 'grid',
    headStyles: { fillColor: primary },
  });

  const finalY = doc.lastAutoTable.finalY + 14;
  doc.setFontSize(9.5);
  doc.text(`Disbursed Date: ${formatDate(salary.initiated_at)}`, 14, finalY);
  doc.text(
    `Staff Confirmation: ${salary.accepted_at ? `Accepted on ${formatDate(salary.accepted_at)}` : 'Pending Staff Acceptance'}`,
    14,
    finalY + 7
  );
  if (salary.notes) {
    doc.text(`Notes: ${salary.notes}`, 14, finalY + 14);
  }

  doc.text('Bursary / Finance Officer', 14, finalY + 30);
  doc.line(14, finalY + 26, 75, finalY + 26);

  doc.text('Staff Signature / Electronic Acceptance', 125, finalY + 30);
  doc.line(125, finalY + 26, 195, finalY + 26);

  doc.save(`${salary.reference_number}_Payslip.pdf`);
}
