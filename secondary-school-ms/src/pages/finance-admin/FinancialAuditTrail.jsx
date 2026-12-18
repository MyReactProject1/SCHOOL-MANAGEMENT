import React, { useEffect, useMemo, useState } from 'react';
import { Search, ShieldCheck, RefreshCw, History } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { formatNaira, formatDate } from '../../utils/formatters';

const LABELS = {
  fee_categories: 'Fee category', fee_structures: 'Fee structure', invoices: 'Student invoice',
  payments: 'Student payment', fee_payment_codes: 'Payment verification code',
  staff_salaries: 'Staff salary / payroll', student_fee_access_locks: 'Student fee restriction',
};
const moneyKeys = new Set(['amount','amount_paid','total_amount','basic_salary','allowances','deductions','net_amount']);
const titleCase = (value = '') => value.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());

function Snapshot({ value }) {
  if (!value) return <span className="text-slate-400">—</span>;
  const entries = Object.entries(value).filter(([key]) => !['id','created_at','updated_at','code_hash'].includes(key));
  return <div className="space-y-1">{entries.slice(0, 8).map(([key, val]) => <div key={key} className="text-xs"><span className="text-slate-500">{titleCase(key)}: </span><span className="font-medium text-slate-800">{val == null ? '—' : moneyKeys.has(key) && !Number.isNaN(Number(val)) ? formatNaira(val) : typeof val === 'object' ? JSON.stringify(val) : String(val)}</span></div>)}{entries.length > 8 && <span className="text-[11px] text-slate-400">+{entries.length - 8} more fields</span>}</div>;
}

export default function FinancialAuditTrail() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [entity, setEntity] = useState('all');

  const load = async () => {
    if (!supabase) { setError('Database connection is not configured.'); setLoading(false); return; }
    setLoading(true); setError('');
    const { data, error: queryError } = await supabase
      .from('financial_audit_events')
      .select('id,actor_id,action,entity,record_id,source,reason,before_data,after_data,occurred_at,profiles:actor_id(full_name,email)')
      .order('occurred_at', { ascending: false }).limit(500);
    if (queryError) setError(queryError.message);
    setEvents(data || []); setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const entities = useMemo(() => [...new Set(events.map((e) => e.entity))], [events]);
  const filtered = useMemo(() => events.filter((e) => {
    const haystack = `${e.entity} ${e.action} ${e.record_id || ''} ${e.profiles?.full_name || ''} ${JSON.stringify(e.before_data || {})} ${JSON.stringify(e.after_data || {})}`.toLowerCase();
    return (entity === 'all' || e.entity === entity) && haystack.includes(search.toLowerCase());
  }), [events, entity, search]);

  return <div className="space-y-6">
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div><div className="flex items-center gap-2 text-primary text-xs font-bold uppercase tracking-wider"><ShieldCheck className="w-4 h-4"/>Immutable financial accountability</div><h1 className="text-2xl font-bold text-slate-900 mt-1">Financial Audit Trail</h1><p className="text-sm text-slate-500 mt-1">A timestamped history of manually recorded finance changes. This system does not connect to banks, POS terminals or payment APIs.</p></div>
      <button onClick={load} className="inline-flex items-center gap-2 border bg-white rounded-lg px-3 py-2 text-sm font-semibold"><RefreshCw className="w-4 h-4"/>Refresh</button>
    </div>
    <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900"><b>Offline transaction policy:</b> Cash, bank transfers, POS payments and salary disbursements happen outside this application. An authorised officer manually records the transaction after checking the offline evidence. The audit trail records who entered or changed the school record, when it happened, and the before/after values; it does not independently verify that money moved.</div>
    <div className="flex flex-col sm:flex-row gap-3 bg-white border rounded-xl p-4"><div className="relative flex-1"><Search className="w-4 h-4 absolute left-3 top-3 text-slate-400"/><input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search person, record, action or amount" className="w-full border rounded-lg pl-9 pr-3 py-2 text-sm"/></div><select value={entity} onChange={(e)=>setEntity(e.target.value)} className="border rounded-lg px-3 py-2 text-sm"><option value="all">All finance records</option>{entities.map((e)=><option key={e} value={e}>{LABELS[e] || titleCase(e)}</option>)}</select></div>
    {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}. Apply migration 00019_financial_audit_trail.sql and confirm your role has audit-read access.</div>}
    <div className="bg-white border rounded-xl overflow-hidden"><div className="px-5 py-4 border-b flex items-center justify-between"><div className="font-bold text-slate-900 flex items-center gap-2"><History className="w-4 h-4"/>Recorded finance activity</div><span className="text-xs text-slate-500">{filtered.length} events · latest 500 loaded</span></div>
      {loading ? <p className="p-5 text-sm text-slate-500">Loading audit events…</p> : filtered.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">No financial audit events match this filter.</p> : <div className="divide-y">{filtered.map((event)=><article key={event.id} className="p-5 space-y-3"><div className="flex flex-col md:flex-row md:items-start md:justify-between gap-2"><div><div className="flex flex-wrap items-center gap-2"><span className={`text-[10px] font-bold rounded-full px-2 py-1 ${event.action==='DELETE'?'bg-red-100 text-red-700':event.action==='INSERT'?'bg-emerald-100 text-emerald-700':'bg-amber-100 text-amber-800'}`}>{event.action}</span><b className="text-sm text-slate-900">{LABELS[event.entity] || titleCase(event.entity)}</b><span className="text-xs text-slate-500">Record: {event.record_id || '—'}</span></div><p className="text-xs text-slate-500 mt-1">By {event.profiles?.full_name || event.profiles?.email || 'System / unavailable'} · {formatDate(event.occurred_at)} · Manual offline entry</p></div><span className="text-[11px] text-slate-500">{event.source}</span></div>{event.reason && <p className="text-xs text-slate-600"><b>Recorded reason / note:</b> {event.reason}</p>}<div className="grid md:grid-cols-2 gap-3"><div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-2">Before</p><Snapshot value={event.before_data}/></div><div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] uppercase tracking-wider font-bold text-slate-500 mb-2">After</p><Snapshot value={event.after_data}/></div></div></article>)}</div>}
    </div>
  </div>;
}
