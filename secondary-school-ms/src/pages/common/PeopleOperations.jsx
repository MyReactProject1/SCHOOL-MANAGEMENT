import React, { useEffect, useMemo, useState } from 'react';
import { CalendarCheck, ClipboardList, IdCard, Printer, CheckCircle2, XCircle, Clock, Users } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useSchool } from '../../contexts/SchoolContext';

const today = () => new Date().toISOString().slice(0, 10);
const field = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white';
const button = 'rounded-lg px-4 py-2 text-sm font-semibold';

export default function PeopleOperations() {
  const { user, profile, roles = [] } = useAuth();
  const { settings, branding } = useSchool();
  const admin = roles.includes('principal') || roles.includes('super_admin') || profile?.role === 'principal' || profile?.role === 'super_admin';
  const [tab, setTab] = useState(admin ? 'attendance' : 'leave');
  const [staff, setStaff] = useState([]);
  const [students, setStudents] = useState([]);
  const [attendance, setAttendance] = useState({});
  const [records, setRecords] = useState([]);
  const [leave, setLeave] = useState([]);
  const [date, setDate] = useState(today());
  const [form, setForm] = useState({ leave_type: 'casual', start_date: today(), end_date: today(), reason: '' });
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [cardType, setCardType] = useState('staff');

  const load = async () => {
    if (!supabase || !user) { setLoading(false); return; }
    setLoading(true); setNotice('');
    const requests = [supabase.from('staff_leave_requests').select('*').order('created_at', { ascending: false })];
    if (admin) {
      requests.push(supabase.from('profiles').select('id,full_name,email,staff_id,designation,role,staff_category,is_active').not('staff_id','is',null).order('full_name'));
      requests.push(supabase.from('students').select('id,first_name,last_name,middle_name,admission_number,photo_url,current_class_id,status,classes(name)').eq('status','active').order('last_name'));
      requests.push(supabase.from('staff_attendance').select('*, profiles:staff_id(full_name,staff_id)').eq('attendance_date', date));
    }
    const results = await Promise.all(requests);
    if (results[0].error) setNotice(`Leave records: ${results[0].error.message}`); else setLeave(results[0].data || []);
    if (admin) {
      if (results[1].error) setNotice(`Staff list: ${results[1].error.message}`); else setStaff(results[1].data || []);
      if (results[2].error) setNotice(`Student list: ${results[2].error.message}`); else setStudents(results[2].data || []);
      if (results[3].error) setNotice(`Attendance: ${results[3].error.message}`); else {
        setRecords(results[3].data || []);
        setAttendance(Object.fromEntries((results[3].data || []).map(x => [x.staff_id, x.status])));
      }
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, [user?.id, date, admin]);

  const saveAttendance = async () => {
    const rows = staff.filter(s => s.is_active !== false && attendance[s.id]).map(s => ({ staff_id: s.id, attendance_date: date, status: attendance[s.id], marked_by: user.id }));
    if (!rows.length) { setNotice('Select an attendance status for at least one staff member.'); return; }
    const { error } = await supabase.from('staff_attendance').upsert(rows, { onConflict: 'staff_id,attendance_date' });
    setNotice(error ? `Attendance could not be saved: ${error.message}` : `Attendance saved for ${rows.length} staff member(s).`);
    if (!error) load();
  };
  const submitLeave = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('staff_leave_requests').insert({ ...form, staff_id: user.id });
    setNotice(error ? `Request could not be submitted: ${error.message}` : 'Leave request submitted for management review.');
    if (!error) { setForm({ leave_type: 'casual', start_date: today(), end_date: today(), reason: '' }); load(); }
  };
  const decideLeave = async (row, status) => {
    const decision_note = window.prompt(`Optional note for this ${status} decision:`, '') || '';
    const { error } = await supabase.from('staff_leave_requests').update({ status, decision_note, reviewed_by: user.id, reviewed_at: new Date().toISOString() }).eq('id', row.id);
    setNotice(error ? `Could not update request: ${error.message}` : `Leave request ${status}.`);
    if (!error) load();
  };
  const cardPeople = useMemo(() => cardType === 'staff' ? staff.filter(s => s.is_active !== false) : students, [cardType, staff, students]);
  const printCards = () => {
    const cards = cardPeople.map(p => {
      const name = cardType === 'staff' ? p.full_name : [p.first_name,p.middle_name,p.last_name].filter(Boolean).join(' ');
      const identifier = cardType === 'staff' ? p.staff_id : p.admission_number;
      const subtitle = cardType === 'staff' ? (p.designation || p.staff_category || 'Staff') : (p.classes?.name || 'Student');
      const photo = p.photo_url || '';
      return `<article class="card">${branding?.logo_url ? `<img class="logo" src="${branding.logo_url}"/>` : ''}<h3>${settings?.school_name || 'School'}</h3><div class="stripe"></div>${photo ? `<img class="photo" src="${photo}"/>` : '<div class="photo placeholder">PHOTO</div>'}<strong>${name || ''}</strong><span>${subtitle}</span><b>${cardType === 'staff' ? 'STAFF ID' : 'ADMISSION NO.'}: ${identifier || ''}</b><small>${settings?.phone || ''}</small></article>`;
    }).join('');
    const w = window.open('', '_blank');
    if (!w) { setNotice('Allow pop-ups to print ID cards.'); return; }
    w.document.write(`<!doctype html><html><head><title>School ID Cards</title><style>body{font-family:Arial;margin:18px;display:grid;grid-template-columns:repeat(2,3.35in);gap:14px}.card{height:2.1in;border:1px solid #9ca3af;border-radius:10px;text-align:center;padding:9px;box-sizing:border-box;position:relative;overflow:hidden}.logo{height:28px;max-width:38px;object-fit:contain}.card h3{font-size:12px;margin:3px}.stripe{height:5px;background:${branding?.primary_color || '#1e3a8a'};margin:5px -9px}.photo{width:58px;height:58px;object-fit:cover;border-radius:50%;display:block;margin:5px auto}.placeholder{background:#e5e7eb;color:#64748b;font-size:9px;line-height:58px}.card strong,.card span,.card b,.card small{display:block;margin:3px;font-size:10px}.card strong{font-size:12px}.card b{font-size:9px}@media print{body{margin:0;gap:8px}}</style></head><body>${cards}</body></html>`);
    w.document.close(); w.focus(); w.print();
  };

  if (loading) return <div className="p-8 text-slate-500">Loading people operations…</div>;
  const tabs = admin ? [['attendance','Staff Attendance',CalendarCheck],['leave','Leave Management',ClipboardList],['cards','ID Card Centre',IdCard]] : [['leave','My Leave Requests',ClipboardList]];
  return <div className="space-y-6">
    <header><h1 className="text-2xl font-bold text-slate-900">People Operations</h1><p className="text-sm text-slate-500 mt-1">Staff attendance, leave approvals and printable school identity cards. These tools run on your existing Supabase database without paid APIs.</p></header>
    {notice && <div className="rounded-lg bg-blue-50 border border-blue-200 text-blue-800 p-3 text-sm">{notice}</div>}
    <div className="flex flex-wrap gap-2 border-b pb-3">{tabs.map(([key,label,Icon]) => <button key={key} onClick={() => setTab(key)} className={`${button} inline-flex items-center gap-2 ${tab===key?'bg-primary text-white':'bg-white border text-slate-700'}`}><Icon size={16}/>{label}</button>)}</div>
    {tab==='attendance' && admin && <section className="bg-white rounded-xl border p-4 space-y-4"><div className="flex flex-wrap justify-between gap-3 items-end"><div><h2 className="font-semibold text-lg">Daily staff attendance</h2><p className="text-xs text-slate-500">Mark each staff member present, absent, late or excused.</p></div><label className="text-sm">Attendance date<input type="date" className={`${field} mt-1`} value={date} onChange={e=>setDate(e.target.value)}/></label></div><div className="grid sm:grid-cols-2 gap-3">{staff.filter(s=>s.is_active!==false).map(s=><div key={s.id} className="border rounded-lg p-3 flex flex-wrap justify-between items-center gap-2"><div><p className="font-medium text-sm">{s.full_name}</p><p className="text-xs text-slate-500">{s.staff_id} · {s.designation || s.staff_category || s.role}</p></div><select className="border rounded-md p-2 text-sm" value={attendance[s.id] || ''} onChange={e=>setAttendance(a=>({...a,[s.id]:e.target.value}))}><option value="">Not marked</option><option value="present">Present</option><option value="late">Late</option><option value="absent">Absent</option><option value="excused">Excused</option></select></div>)}</div>{!staff.length&&<p className="text-sm text-slate-500">No staff records with staff IDs were found.</p>}<button onClick={saveAttendance} className={`${button} bg-primary text-white`}>Save attendance</button></section>}
    {tab==='leave' && <div className="grid lg:grid-cols-2 gap-5"><form onSubmit={submitLeave} className="bg-white rounded-xl border p-4 space-y-3"><h2 className="font-semibold text-lg">{admin?'Submit a leave request':'Request leave'}</h2><label className="block text-sm">Leave type<select className={`${field} mt-1`} value={form.leave_type} onChange={e=>setForm({...form,leave_type:e.target.value})}>{['annual','sick','casual','maternity','paternity','other'].map(x=><option key={x} value={x}>{x[0].toUpperCase()+x.slice(1)}</option>)}</select></label><div className="grid grid-cols-2 gap-3"><label className="text-sm">Start date<input required type="date" className={`${field} mt-1`} value={form.start_date} onChange={e=>setForm({...form,start_date:e.target.value})}/></label><label className="text-sm">End date<input required min={form.start_date} type="date" className={`${field} mt-1`} value={form.end_date} onChange={e=>setForm({...form,end_date:e.target.value})}/></label></div><label className="block text-sm">Reason<textarea required rows="3" className={`${field} mt-1`} value={form.reason} onChange={e=>setForm({...form,reason:e.target.value})}/></label><button className={`${button} bg-primary text-white`}>Submit request</button></form><section className="bg-white rounded-xl border p-4"><h2 className="font-semibold text-lg mb-3">{admin?'Leave requests':'My requests'}</h2><div className="space-y-3 max-h-[560px] overflow-auto">{leave.map(r=><article key={r.id} className="border rounded-lg p-3"><div className="flex justify-between gap-2"><strong className="text-sm">{staff.find(member => member.id === r.staff_id)?.full_name || (r.staff_id === user?.id ? profile?.full_name : 'Staff member') || 'Staff member'}</strong><span className={`text-xs rounded-full px-2 py-1 ${r.status==='approved'?'bg-green-100 text-green-800':r.status==='rejected'?'bg-red-100 text-red-800':'bg-amber-100 text-amber-800'}`}>{r.status}</span></div><p className="text-xs text-slate-500 mt-1 capitalize">{r.leave_type} · {r.start_date} to {r.end_date}</p><p className="text-sm mt-2">{r.reason}</p>{r.decision_note&&<p className="text-xs text-slate-500 mt-1">Management note: {r.decision_note}</p>}{admin&&r.status==='pending'&&<div className="flex gap-2 mt-3"><button onClick={()=>decideLeave(r,'approved')} className="text-xs bg-green-600 text-white rounded px-3 py-1.5 inline-flex gap-1 items-center"><CheckCircle2 size={13}/>Approve</button><button onClick={()=>decideLeave(r,'rejected')} className="text-xs bg-red-600 text-white rounded px-3 py-1.5 inline-flex gap-1 items-center"><XCircle size={13}/>Reject</button></div>}</article>)}{!leave.length&&<p className="text-sm text-slate-500">No leave requests yet.</p>}</div></section></div>}
    {tab==='cards'&&admin&&<section className="bg-white rounded-xl border p-4 space-y-4"><div><h2 className="font-semibold text-lg">Printable ID card centre</h2><p className="text-xs text-slate-500">Generate print-ready cards using school branding. Use your browser's print dialog to print on card stock.</p></div><div className="flex flex-wrap gap-3 items-end"><label className="text-sm">Card type<select className={`${field} mt-1`} value={cardType} onChange={e=>setCardType(e.target.value)}><option value="staff">Staff ID cards</option><option value="student">Student ID cards</option></select></label><div className="text-sm text-slate-500 pb-2">{cardPeople.length} active records available</div><button onClick={printCards} disabled={!cardPeople.length} className={`${button} bg-primary text-white inline-flex items-center gap-2 disabled:opacity-40`}><Printer size={16}/>Print all cards</button></div><div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">{cardPeople.slice(0,9).map(p=><div key={p.id} className="border rounded-lg p-3 text-sm"><div className="flex items-center gap-2"><Users size={16} className="text-primary"/><strong>{cardType==='staff'?p.full_name:[p.first_name,p.last_name].filter(Boolean).join(' ')}</strong></div><p className="text-xs text-slate-500 mt-1">{cardType==='staff'?p.staff_id:p.admission_number}</p></div>)}</div></section>}
  </div>;
}
