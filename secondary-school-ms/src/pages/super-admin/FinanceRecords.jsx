import React from 'react';
import FinancialOverview from '../common/FinancialOverview';
import { Wallet } from 'lucide-react';

export default function FinanceRecords() {
  return <div className="space-y-6"><div><div className="flex items-center gap-2 text-primary text-xs font-bold uppercase tracking-wider"><Wallet className="w-4 h-4"/>Institutional financial oversight</div><h1 className="text-2xl font-bold text-slate-900 mt-1">School Finance Records</h1><p className="text-sm text-slate-500">Read-only financial analysis for the Super Admin. Operational payment recording remains with the Finance Officer and payment approval with the Principal.</p></div><FinancialOverview audience="super_admin"/></div>;
}
