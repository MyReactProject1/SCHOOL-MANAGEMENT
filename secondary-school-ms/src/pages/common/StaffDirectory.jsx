import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { Search, UserRound, ArrowLeft, Mail, Phone, MapPin, GraduationCap, BriefcaseBusiness, Award, Wrench, LoaderCircle, Users } from 'lucide-react';

const CV_SELECT = `profile_id, professional_summary, public_phone, location, education, work_experience, professional_qualifications, skills, profile_photo_path, updated_at, profiles!staff_cv_profiles_profile_id_fkey(full_name,email,staff_id,designation,staff_category)`;

export default function StaffDirectory() {
  const { id } = useParams();
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true); setError(''); setSelected(null); setRows([]);
      try {
        let query = supabase.from('staff_cv_profiles').select(CV_SELECT).eq('publication_status', 'published');
        if (id) query = query.eq('profile_id', id).maybeSingle();
        else query = query.order('updated_at', { ascending: false });
        const { data, error: queryError } = await query;
        if (queryError) throw queryError;
        if (!active) return;
        const items = id ? (data ? [data] : []) : (data || []);
        const hydrated = await Promise.all(items.map(async item => {
          let photoUrl = '';
          if (item.profile_photo_path) {
            const { data: signed, error: photoError } = await supabase.storage.from('staff-profile-photos').createSignedUrl(item.profile_photo_path, 1800);
            if (!photoError) photoUrl = signed?.signedUrl || '';
          }
          return { ...item, photoUrl, person: item.profiles || {} };
        }));
        if (!active) return;
        if (id) setSelected(hydrated[0] || null); else setRows(hydrated);
      } catch (err) { if (active) setError(err.message || 'Unable to load the staff directory.'); }
      finally { if (active) setLoading(false); }
    };
    load();
    return () => { active = false; };
  }, [id]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter(row => [row.person.full_name, row.person.staff_id, row.person.designation, row.person.staff_category, row.person.email, row.location].some(v => String(v || '').toLowerCase().includes(term)));
  }, [rows, search]);

  if (loading) return <div className="py-16 text-center text-slate-500"><LoaderCircle className="w-7 h-7 animate-spin mx-auto mb-2"/>Loading staff information...</div>;
  if (error) return <div className="rounded-xl bg-red-50 text-red-700 p-4">{error}</div>;

  if (id) {
    if (!selected) return <div className="bg-white border rounded-xl p-8 text-center"><UserRound className="w-10 h-10 mx-auto text-slate-400 mb-3"/><h2 className="font-semibold">Published staff CV not found</h2><p className="text-sm text-slate-500 mt-1">This profile may not have been published or is no longer available.</p><Link to="/staff-directory" className="inline-block mt-4 text-blue-700 text-sm">Return to Staff Directory</Link></div>;
    return <StaffCV row={selected}/>;
  }

  return <div className="max-w-6xl mx-auto space-y-6">
    <div><p className="text-sm text-slate-500">School personnel</p><h1 className="text-2xl font-bold text-slate-900">Staff Directory</h1><p className="text-sm text-slate-500 mt-1">Search published professional profiles of school employees.</p></div>
    <div className="bg-white border rounded-xl p-4 flex items-center gap-3"><Search className="w-5 h-5 text-slate-400"/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by staff name, ID, designation or department..." className="flex-1 outline-none text-sm"/></div>
    <div className="flex items-center gap-2 text-sm text-slate-600"><Users className="w-4 h-4"/>{filtered.length} published profile(s)</div>
    {filtered.length === 0 ? <div className="bg-white border rounded-xl p-10 text-center"><UserRound className="w-10 h-10 mx-auto text-slate-300 mb-3"/><p className="font-medium">No published staff profiles found</p><p className="text-sm text-slate-500 mt-1">Try another search or check back after a profile is approved.</p></div> : <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">{filtered.map(row => <Link key={row.profile_id} to={`/staff-directory/${row.profile_id}`} className="bg-white border rounded-xl overflow-hidden hover:shadow-md transition-shadow"><div className="p-5 flex gap-4 items-center"><div className="w-20 h-24 rounded-lg overflow-hidden bg-slate-100 shrink-0 flex items-center justify-center">{row.photoUrl ? <img src={row.photoUrl} alt={row.person.full_name || 'Staff'} className="w-full h-full object-cover"/> : <UserRound className="w-8 h-8 text-slate-400"/>}</div><div className="min-w-0"><h2 className="font-semibold text-slate-900">{row.person.full_name || 'Staff member'}</h2><p className="text-sm text-slate-600 mt-1">{row.person.designation || 'Staff'}</p><p className="text-xs text-slate-500 mt-1">{row.person.staff_category || 'Department not specified'}</p><p className="text-xs text-slate-500 mt-2">{row.person.staff_id || 'Staff ID unavailable'}</p></div></div><div className="border-t px-5 py-3 flex justify-between"><span className="text-xs text-emerald-700 font-medium">Verified profile</span><span className="text-xs text-blue-700 font-medium">View CV →</span></div></Link>)}</div>}
  </div>;
}

function StaffCV({ row }) {
  const person = row.person || {};
  return <div className="max-w-4xl mx-auto space-y-5">
    <Link to="/staff-directory" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-blue-700"><ArrowLeft className="w-4 h-4"/>Back to Staff Directory</Link>
    <article className="bg-white border rounded-xl overflow-hidden">
      <header className="bg-slate-900 text-white p-6 sm:p-8"><div className="flex flex-col sm:flex-row gap-6 items-center sm:items-start"><div className="w-32 h-36 bg-white/10 border border-white/20 rounded-lg overflow-hidden shrink-0 flex items-center justify-center">{row.photoUrl ? <img src={row.photoUrl} alt={person.full_name || 'Staff'} className="w-full h-full object-cover"/> : <UserRound className="w-12 h-12 text-slate-300"/>}</div><div className="flex-1 text-center sm:text-left"><p className="text-xs tracking-widest uppercase text-slate-300">Professional Staff Curriculum Vitae</p><h1 className="text-2xl sm:text-3xl font-bold mt-2">{person.full_name || 'Staff member'}</h1><p className="text-slate-300 mt-2">{person.designation || 'Staff member'}</p><p className="text-sm text-slate-300 mt-3">Staff ID: {person.staff_id || 'Not available'}</p><span className="inline-block mt-3 bg-emerald-600/20 text-emerald-200 rounded-full px-3 py-1 text-xs">Verified & Published</span></div></div></header>
      <div className="p-5 sm:p-8 space-y-7">
        <CVSection title="Personal & Contact Information"><div className="grid sm:grid-cols-2 gap-4 text-sm"><Contact icon={Mail} value={person.email}/><Contact icon={Phone} value={row.public_phone}/><Contact icon={MapPin} value={row.location}/><div><p className="text-xs text-slate-500">Department</p><p className="font-medium">{person.staff_category || 'Not specified'}</p></div></div></CVSection>
        <CVSection title="Professional Summary"><p className="text-sm leading-7 text-slate-700 whitespace-pre-wrap">{row.professional_summary || 'No professional summary provided.'}</p></CVSection>
        <CVSection title="Educational Background"><CVList icon={GraduationCap} items={row.education}/></CVSection>
        <CVSection title="Employment & Work Experience"><CVList icon={BriefcaseBusiness} items={row.work_experience}/></CVSection>
        <CVSection title="Professional Qualifications & Training"><CVList icon={Award} items={row.professional_qualifications}/></CVSection>
        <CVSection title="Skills & Competencies"><div className="flex flex-wrap gap-2">{(row.skills || []).length ? row.skills.map((skill, i) => <span key={i} className="bg-slate-100 text-slate-700 rounded-full px-3 py-2 text-xs">{skill}</span>) : <p className="text-sm text-slate-500">No skills listed.</p>}</div></CVSection>
      </div>
      <footer className="bg-slate-50 border-t px-6 py-4 text-xs text-slate-500 flex justify-between gap-3"><span>Official School Staff Directory</span><span>Verified professional profile</span></footer>
    </article>
  </div>;
}
function CVSection({ title, children }) { return <section className="space-y-3"><h2 className="font-bold text-slate-900 border-b pb-2">{title}</h2>{children}</section>; }
function CVList({ icon: Icon, items }) { const values = Array.isArray(items) ? items : []; return values.length ? <div className="space-y-3">{values.map((item, i) => <div key={i} className="flex gap-3 items-start"><Icon className="w-4 h-4 text-slate-500 mt-1 shrink-0"/><p className="text-sm text-slate-700 whitespace-pre-wrap">{item}</p></div>)}</div> : <p className="text-sm text-slate-500">No information provided.</p>; }
function Contact({ icon: Icon, value }) { return value ? <div className="flex gap-2 items-center text-slate-700"><Icon className="w-4 h-4 text-slate-400"/><span className="break-all">{value}</span></div> : null; }
