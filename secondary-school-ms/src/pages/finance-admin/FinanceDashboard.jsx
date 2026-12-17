import React, { useEffect, useState } from 'react';
import { CreditCard, FileText, AlertCircle } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import StatCard from '../../components/common/StatCard';
import StaffSalarySummary from '../../components/common/StaffSalarySummary';
import { formatNaira } from '../../utils/formatters';

export default function FinanceDashboard() {
  const [summary, setSummary] = useState({ billed: 0, collected: 0, outstanding: 0 });

  useEffect(() => {
    supabase.from('invoices').select('total_amount, amount_paid').then(({ data }) => {
      const billed = (data || []).reduce((s, i) => s + Number(i.total_amount || 0), 0);
      const collected = (data || []).reduce((s, i) => s + Number(i.amount_paid || 0), 0);
      setSummary({ billed, collected, outstanding: Math.max(0, billed - collected) });
    });
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Finance & Bursary Overview</h1>
        <p className="text-sm text-slate-500">Summary of termly fee billing, collections, and outstanding balances.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Total Billed" value={formatNaira(summary.billed)} icon={FileText} />
        <StatCard title="Total Collected" value={formatNaira(summary.collected)} icon={CreditCard} />
        <StatCard title="Outstanding Balance" value={formatNaira(summary.outstanding)} icon={AlertCircle} />
      </div>
      <StaffSalarySummary />
    </div>
  );
}
