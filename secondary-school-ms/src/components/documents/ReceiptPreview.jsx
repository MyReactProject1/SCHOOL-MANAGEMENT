import React from 'react';
import { useSchool } from '../../contexts/SchoolContext';
import { formatNaira, formatDate } from '../../utils/formatters';

export default function ReceiptPreview({ payment, student, invoice }) {
  const { settings, branding } = useSchool();

  if (!payment) return null;

  return (
    <div className="bg-white border border-slate-300 rounded-lg p-6 max-w-xl mx-auto shadow-sm">
      <div className="text-center border-b pb-4 mb-4">
        <h3 className="text-lg font-bold uppercase" style={{ color: branding?.primary_color }}>
          {settings?.school_name}
        </h3>
        <p className="text-xs text-slate-500">{settings?.address}</p>
        <span className="inline-block mt-2 px-3 py-0.5 bg-emerald-100 text-emerald-800 text-xs font-semibold rounded">
          OFFICIAL PAYMENT RECEIPT
        </span>
      </div>

      <div className="space-y-2 text-sm mb-6">
        <div className="flex justify-between">
          <span className="text-slate-500">Receipt No:</span>
          <span className="font-semibold">{payment.receipt_number}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Date:</span>
          <span>{formatDate(payment.payment_date)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Student:</span>
          <span>{student?.first_name} {student?.last_name} ({student?.admission_number})</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Invoice:</span>
          <span>{invoice?.invoice_number}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Method:</span>
          <span className="capitalize">{payment.payment_method}</span>
        </div>
        <div className="flex justify-between border-t pt-2 text-base font-bold">
          <span>Amount Paid:</span>
          <span className="text-emerald-700">{formatNaira(payment.amount)}</span>
        </div>
      </div>
    </div>
  );
}
