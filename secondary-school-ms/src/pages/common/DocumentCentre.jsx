import React, { useEffect, useState } from 'react';
import { FileText, Printer, Save, Download, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useSchool } from '../../contexts/SchoolContext';

const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white';
const btn = 'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold';
const types = [
  ['staff_appointment','Staff Appointment Letter'], ['staff_promotion','Staff Promotion Letter'],
  ['staff_warning','Staff Warning Letter'], ['staff_confirmation','Staff Confirmation Letter'],
  ['student_admission','Student Admission Letter'], ['student_transfer','Student Transfer Certificate'],
  ['school_leaving','School Leaving Certificate'], ['good_conduct','Certificate of Good Conduct'],
  ['general','General Official Letter']
];
const dateNow = () => new Date().toISOString().slice(0,10);
const ref = () => `DOC-${new Date().getFullYear()}-${Math.random().toString(36).slice(2,8).toUpperCase()}`;
const templates = {
  staff_appointment: (n, school) => `Dear ${n || '[Staff Name]'},\n\nAPPOINTMENT LETTER\n\nWe are pleased to offer you an appointment with ${school} in the position of [Designation], with effect from [Start Date]. Your duties and conditions of service will be communicated by the school management.\n\nPlease sign and return a copy of this letter to indicate your acceptance.\n\nCongratulations.\n\nYours faithfully,\nFor: ${school}\nThe Management`,
  staff_promotion: (n, school) => `Dear ${n || '[Staff Name]'},\n\nPROMOTION LETTER\n\nWe are pleased to inform you that management has approved your promotion to [New Designation], effective [Effective Date]. We appreciate your contribution and encourage you to bring the same commitment to your new responsibilities.\n\nCongratulations.\n\nYours faithfully,\nFor: ${school}\nThe Management`,
  staff_warning: (n, school) => `Dear ${n || '[Staff Name]'},\n\nOFFICIAL WARNING\n\nThis letter serves as a formal warning concerning [State the issue and relevant date]. You are required to provide an explanation and take corrective action in line with the school's policies. You may submit a written response to management.\n\nYours faithfully,\nFor: ${school}\nThe Management`,
  staff_confirmation: (n, school) => `Dear ${n || '[Staff Name]'},\n\nCONFIRMATION OF APPOINTMENT\n\nFollowing the successful completion of your probationary period, management is pleased to confirm your appointment as [Designation], effective [Effective Date]. All other conditions of service remain subject to the school's staff policies.\n\nYours faithfully,\nFor: ${school}\nThe Management`,
  student_admission: (n, school) => `Dear Parent/Guardian of ${n || '[Student Name]'},\n\nOFFER OF ADMISSION\n\nWe are pleased to offer [Student Name] admission into [Class] at ${school} for the [Academic Session] session. Admission is subject to completion of the school's registration requirements.\n\nWe look forward to welcoming your family.\n\nYours faithfully,\nFor: ${school}\nThe Management`,
  student_transfer: (n, school) => `TO WHOM IT MAY CONCERN\n\nTRANSFER CERTIFICATE\n\nThis is to certify that ${n || '[Student Name]'} was a student of ${school}, in [Class], during the [Academic Session] session. The student is hereby permitted to transfer to another institution.\n\nThis certificate is issued upon request for official purposes.\n\nSchool stamp and authorised signature`,
  school_leaving: (n, school) => `TO WHOM IT MAY CONCERN\n\nSCHOOL LEAVING CERTIFICATE\n\nThis is to certify that ${n || '[Student Name]'} attended ${school} and completed/left [Class] in [Academic Session].\n\nThis certificate is issued on request for whatever official purpose it may serve.\n\nSchool stamp and authorised signature`,
  good_conduct: (n, school) => `TO WHOM IT MAY CONCERN\n\nCERTIFICATE OF GOOD CONDUCT\n\nThis is to certify that ${n || '[Name]'} was known to ${school} as a [Student/Staff] member. According to the school's available records, their conduct during the period [Period] was [Insert factual assessment].\n\nIssued upon request.\n\nSchool stamp and authorised signature`,
  general: (n, school) => `Dear ${n || '[Recipient]'},\n\n[Write the purpose of this letter.]\n\nYours faithfully,\nFor: ${school}\nThe Management`
};

export default function DocumentCentre() {
  const { user, roles = [], profile } = useAuth();
  const { settings, branding } = useSchool();
  const school = settings?.school_name || 'School Management';
  const [form, setForm] = useState({ document_type:'staff_appointment', recipient_name:'', recipient_role:'', title:'', issue_date:dateNow(), content:templates.staff_appointment('',school), reference_number:ref() });
  const [saved, setSaved] = useState([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');
  const canManage = roles.includes('principal') || roles.includes('super_admin') || profile?.role === 'principal' || profile?.role === 'super_admin';
  const load = async () => {
    if (!supabase || !canManage) return;
    const { data, error } = await supabase.from('school_documents').select('*').order('created_at',{ascending:false}).limit(100);
    if (error) setNotice(`Could not load saved documents: ${error.message}`); else setSaved(data || []);
  };
  useEffect(() => { load(); }, [user?.id, canManage]);
  const update = (key, value) => setForm(old => ({...old,[key]:value}));
  const selectType = type => {
    const label = types.find(t=>t[0]===type)?.[1] || 'Official Letter';
    setForm(old => ({...old,document_type:type,title:label,content:templates[type](old.recipient_name,school)}));
  };
  const printDoc = (doc=form) => {
    const safe = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const w = window.open('','_blank');
    if (!w) { setNotice('Allow pop-ups to print the document.'); return; }
    w.document.write(`<!doctype html><html><head><title>${safe(doc.title || 'School Document')}</title><style>body{font-family:Arial,sans-serif;color:#172033;margin:0;padding:42px;line-height:1.65}.head{text-align:center;border-bottom:3px solid ${branding?.primary_color || '#1e3a8a'};padding-bottom:16px;margin-bottom:28px}.logo{max-height:72px;max-width:100px;object-fit:contain}.school{font-size:22px;font-weight:700;margin:8px}.meta{display:flex;justify-content:space-between;font-size:12px;color:#475569;margin-bottom:28px}.title{text-align:center;font-weight:700;font-size:17px;text-decoration:underline;margin:24px 0}.body{white-space:pre-wrap;font-size:14px}.footer{margin-top:70px;font-size:12px;color:#475569}@media print{body{padding:25mm}}</style></head><body><header class="head">${branding?.logo_url?`<img class="logo" src="${safe(branding.logo_url)}"/>`:''}<div class="school">${safe(school)}</div><div>${safe(settings?.address || '')} ${safe(settings?.phone || '')}</div></header><div class="meta"><span>Ref: ${safe(doc.reference_number)}</span><span>Date: ${safe(doc.issue_date)}</span></div><div><b>${safe(doc.recipient_name)}</b>${doc.recipient_role?`<br/>${safe(doc.recipient_role)}`:''}</div><div class="title">${safe(doc.title)}</div><div class="body">${safe(doc.content)}</div><div class="footer">Generated by ${safe(school)} document centre.</div></body></html>`);
    w.document.close(); w.focus(); setTimeout(()=>w.print(),300);
  };
  const save = async e => {
    e.preventDefault(); setBusy(true); setNotice('');
    const payload = { document_type:form.document_type, title:form.title, recipient_name:form.recipient_name, recipient_role:form.recipient_role, reference_number:form.reference_number, issue_date:form.issue_date, content:form.content, created_by:user.id };
    const { error } = await supabase.from('school_documents').insert(payload);
    setBusy(false);
    if (error) setNotice(`Document was not saved: ${error.message}. Apply the document-centre database migration first.`);
    else { setNotice('Document saved successfully. You can print it or find it in the saved documents list.'); load(); }
  };
  if (!canManage) return <div className="rounded-xl border bg-white p-6"><h1 className="text-xl font-bold">Document Centre</h1><p className="mt-2 text-sm text-slate-600">This area is available to the Principal and Super Admin only.</p></div>;
  return <div className="space-y-6">
    <header><div className="flex items-center gap-3"><div className="rounded-xl bg-blue-50 p-3 text-primary"><FileText/></div><div><h1 className="text-2xl font-bold text-slate-900">Professional Document Centre</h1><p className="text-sm text-slate-500">Prepare, save and print official school documents using your school branding. No paid API required.</p></div></div></header>
    {notice && <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">{notice}</div>}
    <form onSubmit={save} className="grid lg:grid-cols-2 gap-5">
      <section className="bg-white border rounded-xl p-5 space-y-4">
        <h2 className="font-semibold">Document details</h2>
        <label className="block text-sm">Document type<select className={`${input} mt-1`} value={form.document_type} onChange={e=>selectType(e.target.value)}>{types.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label className="block text-sm">Document heading<input required className={`${input} mt-1`} value={form.title} onChange={e=>update('title',e.target.value)}/></label>
        <label className="block text-sm">Recipient name<input required className={`${input} mt-1`} value={form.recipient_name} onChange={e=>update('recipient_name',e.target.value)} onBlur={()=>{if(!form.content) update('content',templates[form.document_type](form.recipient_name,school));}} placeholder="Full name"/></label>
        <label className="block text-sm">Recipient designation / address<input className={`${input} mt-1`} value={form.recipient_role} onChange={e=>update('recipient_role',e.target.value)} placeholder="Optional"/></label>
        <div className="grid sm:grid-cols-2 gap-3"><label className="block text-sm">Issue date<input required type="date" className={`${input} mt-1`} value={form.issue_date} onChange={e=>update('issue_date',e.target.value)}/></label><label className="block text-sm">Reference number<input required className={`${input} mt-1`} value={form.reference_number} onChange={e=>update('reference_number',e.target.value)}/></label></div>
        <div className="flex flex-wrap gap-2"><button type="button" onClick={()=>update('content',templates[form.document_type](form.recipient_name,school))} className={`${btn} border text-slate-700`}><RefreshCw size={16}/>Load template</button><button type="button" onClick={()=>setForm(old=>({...old,reference_number:ref(),issue_date:dateNow(),content:templates[old.document_type](old.recipient_name,school)}))} className={`${btn} border text-slate-700`}>New document</button></div>
      </section>
      <section className="bg-white border rounded-xl p-5 space-y-3"><div><h2 className="font-semibold">Document content</h2><p className="text-xs text-slate-500 mt-1">Edit the template before saving or printing. Replace all bracketed instructions with verified information.</p></div><textarea required rows={19} className={`${input} min-h-[420px] font-mono leading-6`} value={form.content} onChange={e=>update('content',e.target.value)} placeholder="Document text..."/><div className="flex flex-wrap gap-2"><button disabled={busy} className={`${btn} bg-primary text-white disabled:opacity-50`}><Save size={16}/>{busy?'Saving…':'Save document'}</button><button type="button" onClick={()=>printDoc()} className={`${btn} border text-slate-700`}><Printer size={16}/>Print / Save as PDF</button></div></section>
    </form>
    <section className="bg-white border rounded-xl p-5 space-y-3"><div className="flex flex-wrap justify-between gap-3 items-center"><div><h2 className="font-semibold">Saved documents</h2><p className="text-xs text-slate-500">The latest 100 documents saved by school management.</p></div><input className={`${input} max-w-xs`} value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Search recipient or reference"/></div><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left border-b text-slate-500"><th className="py-2 pr-3">Document</th><th className="py-2 pr-3">Recipient</th><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Reference</th><th className="py-2">Action</th></tr></thead><tbody>{saved.filter(d=>`${d.title} ${d.recipient_name} ${d.reference_number}`.toLowerCase().includes(filter.toLowerCase())).map(d=><tr key={d.id} className="border-b last:border-0"><td className="py-3 pr-3 font-medium">{d.title}</td><td className="py-3 pr-3">{d.recipient_name}</td><td className="py-3 pr-3">{d.issue_date}</td><td className="py-3 pr-3 text-xs">{d.reference_number}</td><td className="py-3"><button onClick={()=>printDoc(d)} className="inline-flex items-center gap-1 text-primary font-semibold"><Download size={14}/>Print</button></td></tr>)}</tbody></table>{!saved.length&&<p className="py-5 text-sm text-slate-500">No saved documents yet.</p>}</div></section>
  </div>;
}
