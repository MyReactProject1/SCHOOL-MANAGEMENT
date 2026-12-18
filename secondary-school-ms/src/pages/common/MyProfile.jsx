import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import {
  UserRound, Upload, FileText, ShieldCheck, Clock, AlertCircle,
  Download, KeyRound, Camera, Save, Send, GraduationCap,
  BriefcaseBusiness, Award, Wrench, Eye, RefreshCw
} from 'lucide-react';

const DOCUMENT_TYPES = [
  ['government_id', 'Government-issued ID'],
  ['proof_of_address', 'Proof of address'],
  ['birth_certificate', 'Birth certificate'],
  ['academic_certificate', 'Academic certificate / previous result'],
  ['cv', 'CV / Resume'],
  ['professional_certificate', 'Professional certificate / licence'],
  ['guardian_id', 'Parent / guardian ID'],
  ['transfer_certificate', 'Transfer certificate / school leaving document'],
  ['other', 'Other supporting document'],
];

const EMPTY_CV = {
  professional_summary: '', public_phone: '', location: '',
  education: '', work_experience: '',
  professional_qualifications: '', skills: '',
  profile_photo_path: '', publication_status: 'draft', review_note: null,
};

const toText = (value) => Array.isArray(value) ? value.join('\n') : '';
const toArray = (value) => value.split('\n').map((v) => v.trim()).filter(Boolean);

export default function MyProfile() {
  const { user, profile, roles = [], refreshProfile } = useAuth();
  const canReviewDocuments = roles.includes('super_admin') || roles.includes('principal') || roles.includes('student_admin');
  const canReviewCV = roles.includes('super_admin') || roles.includes('principal');
  const isEmployee = Boolean(profile && profile.role !== 'student' && profile.role !== 'super_admin');

  const [phone, setPhone] = useState(profile?.phone || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [documents, setDocuments] = useState([]);
  const [documentQueue, setDocumentQueue] = useState([]);
  const [docType, setDocType] = useState('government_id');
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingPhone, setSavingPhone] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [cv, setCv] = useState(EMPTY_CV);
  const [cvLoading, setCvLoading] = useState(true);
  const [cvSaving, setCvSaving] = useState(false);
  const [cvSubmitting, setCvSubmitting] = useState(false);
  const [passportFile, setPassportFile] = useState(null);
  const [passportPreview, setPassportPreview] = useState('');
  const [cvQueue, setCvQueue] = useState([]);

  const setCVField = (key, value) => setCv((old) => ({ ...old, [key]: value }));

  const loadDocuments = async () => {
    if (!supabase || !user?.id) return;
    setLoading(true);
    const { data, error: loadError } = await supabase.from('user_documents')
      .select('id, document_type, original_file_name, status, review_note, created_at, storage_path')
      .eq('user_id', user.id).order('created_at', { ascending: false });
    if (loadError) setError(loadError.message);
    else setDocuments(data || []);

    if (canReviewDocuments) {
      let query = supabase.from('user_documents')
        .select('id,user_id,document_type,original_file_name,status,review_note,created_at,storage_path,profiles!user_documents_user_id_fkey(full_name,role,staff_id,admission_number)')
        .order('created_at', { ascending: false }).limit(100);
      if (roles.includes('student_admin') && !roles.includes('principal') && !roles.includes('super_admin')) query = query.eq('profiles.role', 'student');
      const { data: queue, error: queueError } = await query;
      if (!queueError) setDocumentQueue(queue || []);
    }
    setLoading(false);
  };

  const loadCV = async () => {
    if (!supabase || !user?.id || !isEmployee) { setCvLoading(false); return; }
    setCvLoading(true);
    const { data, error: loadError } = await supabase.from('staff_cv_profiles').select('*').eq('profile_id', user.id).maybeSingle();
    if (loadError) setError(loadError.message);
    if (data) {
      setCv({ ...EMPTY_CV, ...data,
        education: toText(data.education),
        work_experience: toText(data.work_experience),
        professional_qualifications: toText(data.professional_qualifications),
        skills: toText(data.skills),
      });
      if (data.profile_photo_path) {
        const { data: signed } = await supabase.storage.from('staff-profile-photos').createSignedUrl(data.profile_photo_path, 3600);
        setPassportPreview(signed?.signedUrl || '');
      } else setPassportPreview('');
    }
    if (canReviewCV) {
      const { data: queue, error: queueError } = await supabase.from('staff_cv_profiles')
        .select('*').eq('publication_status', 'submitted').order('updated_at', { ascending: true });
      if (!queueError) setCvQueue(queue || []);
    }
    setCvLoading(false);
  };

  useEffect(() => { loadDocuments(); }, [user?.id, canReviewDocuments, roles.join(',')]);
  useEffect(() => { loadCV(); }, [user?.id, isEmployee, canReviewCV]);

  const changePassword = async (event) => {
    event.preventDefault(); setError(''); setMessage('');
    if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setError('Use at least 8 characters, including one uppercase letter and one number.'); return;
    }
    if (newPassword !== confirmNewPassword) { setError('The new passwords do not match.'); return; }
    if (!currentPassword) { setError('Enter your current password to continue.'); return; }
    setChangingPassword(true);
    try {
      const { error: verifyError } = await supabase.auth.signInWithPassword({ email: user.email, password: currentPassword });
      if (verifyError) throw new Error('Your current password is incorrect.');
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      setCurrentPassword(''); setNewPassword(''); setConfirmNewPassword('');
      setMessage('Your password has been changed successfully.'); await refreshProfile();
    } catch (err) { setError(err.message || 'Unable to change password.'); }
    finally { setChangingPassword(false); }
  };

  const savePhone = async (event) => {
    event.preventDefault(); setSavingPhone(true); setError(''); setMessage('');
    const { error: saveError } = await supabase.rpc('update_my_contact_details', { p_phone: phone.trim() || null });
    if (saveError) setError(saveError.message);
    else { setMessage('Your contact details have been updated.'); await refreshProfile(); }
    setSavingPhone(false);
  };

  const uploadDocument = async (event) => {
    event.preventDefault();
    if (!file) { setError('Choose a document first.'); return; }
    if (file.size > 10 * 1024 * 1024) { setError('Each document must be 10 MB or smaller.'); return; }
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) { setError('Upload a PDF, JPG or PNG file.'); return; }
    setUploading(true); setError(''); setMessage('');
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${user.id}/${crypto.randomUUID()}-${safeName}`;
    const { error: storageError } = await supabase.storage.from('user-documents').upload(path, file, { contentType: file.type, upsert: false });
    if (storageError) { setError(storageError.message); setUploading(false); return; }
    const { error: rowError } = await supabase.from('user_documents').insert({ user_id: user.id, document_type: docType, storage_path: path, original_file_name: file.name, mime_type: file.type, file_size: file.size });
    if (rowError) { await supabase.storage.from('user-documents').remove([path]); setError(rowError.message); }
    else { setMessage('Document uploaded and submitted for school verification.'); setFile(null); const input = document.getElementById('profile-document-file'); if (input) input.value = ''; await loadDocuments(); }
    setUploading(false);
  };

  const reviewDocument = async (doc, status) => {
    const note = status === 'rejected' ? window.prompt('Please provide a reason for rejecting this document:') : window.prompt('Optional verification note:');
    if (status === 'rejected' && !note?.trim()) return;
    const { error: reviewError } = await supabase.from('user_documents').update({ status, review_note: note?.trim() || null, reviewed_by: user.id, reviewed_at: new Date().toISOString() }).eq('id', doc.id);
    if (reviewError) setError(reviewError.message); else { setMessage(`Document ${status}.`); await loadDocuments(); }
  };

  const openDocument = async (doc) => {
    const { data, error: signedError } = await supabase.storage.from('user-documents').createSignedUrl(doc.storage_path, 60);
    if (signedError) setError(signedError.message); else window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  const uploadPassport = async () => {
    if (!passportFile) return cv.profile_photo_path || null;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(passportFile.type)) throw new Error('Passport photo must be JPG, PNG or WEBP.');
    if (passportFile.size > 5 * 1024 * 1024) throw new Error('Passport photo must be 5 MB or smaller.');
    const ext = passportFile.name.split('.').pop()?.toLowerCase() || 'jpg';
    const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await supabase.storage.from('staff-profile-photos').upload(path, passportFile, { contentType: passportFile.type, upsert: false });
    if (uploadError) throw uploadError;
    return path;
  };

  const saveCV = async (event, submit = false) => {
    event?.preventDefault(); setCvSaving(true); setCvSubmitting(submit); setError(''); setMessage('');
    let newPhotoPath = null;
    try {
      if (!cv.professional_summary.trim()) throw new Error('Please enter your professional summary before saving.');
      const photoPath = await uploadPassport();
      if (photoPath && photoPath !== cv.profile_photo_path) newPhotoPath = photoPath;
      const { data: oldRow } = await supabase.from('staff_cv_profiles').select('profile_photo_path').eq('profile_id', user.id).maybeSingle();
      const payload = {
        profile_id: user.id,
        professional_summary: cv.professional_summary.trim(),
        public_phone: cv.public_phone.trim() || null,
        location: cv.location.trim() || null,
        education: toArray(cv.education),
        work_experience: toArray(cv.work_experience),
        professional_qualifications: toArray(cv.professional_qualifications),
        skills: toArray(cv.skills),
        profile_photo_path: photoPath,
      };
      const { error: saveError } = await supabase.from('staff_cv_profiles').upsert(payload, { onConflict: 'profile_id' });
      if (saveError) throw saveError;
      if (submit) {
        const { error: submitError } = await supabase.from('staff_cv_profiles').update({ publication_status: 'submitted' }).eq('profile_id', user.id);
        if (submitError) throw submitError;
      }
      if (oldRow?.profile_photo_path && oldRow.profile_photo_path !== photoPath) await supabase.storage.from('staff-profile-photos').remove([oldRow.profile_photo_path]);
      setPassportFile(null); setMessage(submit ? 'Your CV has been submitted to the Principal / Super Admin for verification.' : 'Your CV draft has been saved.'); await loadCV();
    } catch (err) {
      if (newPhotoPath) await supabase.storage.from('staff-profile-photos').remove([newPhotoPath]);
      setError(err.message || 'Unable to save your CV.');
    } finally { setCvSaving(false); setCvSubmitting(false); }
  };

  const reviewCV = async (row, status) => {
    let note = null;
    if (status === 'changes_requested') {
      note = window.prompt('Explain the changes required:');
      if (!note?.trim()) return;
    }
    const { error: reviewError } = await supabase.from('staff_cv_profiles').update({ publication_status: status, review_note: note }).eq('profile_id', row.profile_id);
    if (reviewError) setError(reviewError.message);
    else { setMessage(status === 'published' ? 'Staff CV approved and published.' : 'CV returned to staff for corrections.'); await loadCV(); }
  };

  const choosePassport = (event) => {
    const selected = event.target.files?.[0]; if (!selected) return;
    setPassportFile(selected); setPassportPreview(URL.createObjectURL(selected));
  };

  const schoolId = profile?.staff_id || profile?.admission_number || 'Assigned by school';
  const statusLabel = (cv.publication_status || 'draft').replaceAll('_', ' ');

  return <div className="space-y-6 max-w-5xl pb-10">
    <div><p className="text-sm text-slate-500">Account settings and professional record</p><h1 className="text-2xl font-bold text-slate-900">My Profile & Professional CV</h1><p className="text-sm text-slate-600 mt-1">Maintain your account, complete your CV and submit it for school verification.</p></div>
    {message && <div className="rounded-lg bg-emerald-50 text-emerald-800 p-3 text-sm">{message}</div>}
    {error && <div className="rounded-lg bg-red-50 text-red-700 p-3 text-sm">{error}</div>}

    {isEmployee && <>
      <section className="bg-white border rounded-xl overflow-hidden">
        <div className="bg-slate-900 text-white p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-6">
          <div className="w-32 h-36 rounded-lg overflow-hidden bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
            {passportPreview ? <img src={passportPreview} alt="Staff passport" className="w-full h-full object-cover" /> : <div className="text-center text-slate-300"><Camera className="w-9 h-9 mx-auto mb-2"/><span className="text-xs">Passport photograph</span></div>}
          </div>
          <div className="flex-1 text-center sm:text-left">
            <p className="text-xs uppercase tracking-widest text-slate-300">Professional Staff Curriculum Vitae</p>
            <h2 className="text-2xl font-bold mt-2">{profile?.full_name || 'Staff name'}</h2>
            <p className="text-slate-300 mt-1">{profile?.designation || 'Staff designation'}</p>
            <p className="text-sm text-slate-300 mt-2">{profile?.staff_category || 'School staff'} · Staff ID: {profile?.staff_id || 'Pending assignment'}</p>
            <label className="inline-flex items-center gap-2 mt-4 bg-white text-slate-900 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer hover:bg-slate-100"><Camera className="w-4 h-4"/> {passportPreview ? 'Change passport photograph' : 'Upload passport photograph'}<input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={choosePassport}/></label>
            <p className="text-xs text-slate-300 mt-2">JPG, PNG or WEBP · Maximum 5 MB</p>
          </div>
        </div>
        <div className="p-5 flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-slate-500 uppercase">CV publication status</p><span className={`inline-flex mt-1 rounded-full px-3 py-1 text-xs font-semibold capitalize ${cv.publication_status === 'published' ? 'bg-emerald-100 text-emerald-800' : cv.publication_status === 'submitted' ? 'bg-blue-100 text-blue-800' : cv.publication_status === 'changes_requested' ? 'bg-orange-100 text-orange-800' : 'bg-slate-100 text-slate-700'}`}>{statusLabel}</span></div><p className="text-xs text-slate-500">Only approved and published CVs appear in Staff Directory.</p></div>
        {cv.review_note && <div className="mx-5 mb-5 rounded-lg bg-orange-50 text-orange-800 p-3 text-sm"><strong>School review note:</strong> {cv.review_note}</div>}
      </section>

      {cvLoading ? <div className="bg-white border rounded-xl p-6 text-sm text-slate-500"><RefreshCw className="inline w-4 h-4 animate-spin mr-2"/>Loading CV...</div> : <form onSubmit={(e) => saveCV(e, false)} className="space-y-5">
        <CVCard number="01" title="Personal & Contact Information" icon={UserRound}>
          <div className="grid sm:grid-cols-2 gap-4 text-sm"><ReadOnly label="Full name" value={profile?.full_name}/><ReadOnly label="Permanent Staff ID" value={profile?.staff_id}/><ReadOnly label="Institutional email" value={profile?.email || user?.email}/><ReadOnly label="Designation" value={profile?.designation}/><ReadOnly label="Department" value={profile?.staff_category}/><TextField label="Public contact phone" value={cv.public_phone} onChange={v => setCVField('public_phone', v)} placeholder="Phone number to display on CV"/><TextField label="City / Location" value={cv.location} onChange={v => setCVField('location', v)} placeholder="City or town"/></div>
          <p className="text-xs text-slate-500">Official name, email, Staff ID and designation are read from your school account and cannot be changed here.</p>
        </CVCard>
        <CVCard number="02" title="Professional Summary" icon={UserRound}><textarea rows={5} value={cv.professional_summary} onChange={e => setCVField('professional_summary', e.target.value)} className="w-full border rounded-lg p-3 text-sm" placeholder="Summarise your professional background, experience, strengths and career achievements..."/></CVCard>
        <CVCard number="03" title="Educational Background" icon={GraduationCap}><p className="text-xs text-slate-500">One qualification per line. Format: Qualification | Institution | Year</p><textarea rows={5} value={cv.education} onChange={e => setCVField('education', e.target.value)} className="w-full border rounded-lg p-3 text-sm" placeholder={'B.Ed Mathematics | University Name | 2020\nNCE | College Name | 2016'}/></CVCard>
        <CVCard number="04" title="Employment & Work Experience" icon={BriefcaseBusiness}><p className="text-xs text-slate-500">One position per line. Format: Position | Organisation | Duration | Responsibilities</p><textarea rows={6} value={cv.work_experience} onChange={e => setCVField('work_experience', e.target.value)} className="w-full border rounded-lg p-3 text-sm" placeholder={'Mathematics Teacher | ABC School | 2020–2024 | Teaching and assessment\nSenior Teacher | XYZ School | 2024–Present | Curriculum development'}/></CVCard>
        <CVCard number="05" title="Professional Qualifications & Training" icon={Award}><p className="text-xs text-slate-500">Enter one certificate, licence or training programme per line.</p><textarea rows={4} value={cv.professional_qualifications} onChange={e => setCVField('professional_qualifications', e.target.value)} className="w-full border rounded-lg p-3 text-sm" placeholder={'Teaching certificate\nClassroom management training'}/></CVCard>
        <CVCard number="06" title="Skills & Competencies" icon={Wrench}><p className="text-xs text-slate-500">Enter one skill per line.</p><textarea rows={4} value={cv.skills} onChange={e => setCVField('skills', e.target.value)} className="w-full border rounded-lg p-3 text-sm" placeholder={'Classroom management\nMicrosoft Office\nCommunication\nLeadership'}/></CVCard>
        <div className="bg-white border rounded-xl p-5 flex flex-col sm:flex-row justify-between gap-3"><button type="submit" disabled={cvSaving} className="inline-flex justify-center items-center gap-2 rounded-lg border px-5 py-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"><Save className="w-4 h-4"/>{cvSaving && !cvSubmitting ? 'Saving...' : 'Save CV Draft'}</button><button type="button" disabled={cvSaving} onClick={(e) => saveCV(e, true)} className="inline-flex justify-center items-center gap-2 rounded-lg bg-slate-900 text-white px-5 py-3 text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"><Send className="w-4 h-4"/>{cvSubmitting ? 'Submitting...' : 'Submit for Verification'}</button></div>
      </form>}

      {canReviewCV && <section className="bg-white border rounded-xl p-5 space-y-4"><div><h2 className="font-semibold">Staff CV Verification</h2><p className="text-sm text-slate-500 mt-1">Only the Principal or Super Admin can publish a staff CV.</p></div>{cvQueue.length === 0 ? <p className="text-sm text-slate-500">No CVs waiting for review.</p> : cvQueue.map(row => <div key={row.profile_id} className="border rounded-lg p-4 space-y-3"><div><p className="font-semibold">{row.full_name || 'Staff member'}</p><p className="text-xs text-slate-500">{row.staff_id || 'No Staff ID'} · {row.designation || 'Staff'}</p></div><p className="text-sm text-slate-600">{row.professional_summary}</p><div className="flex flex-wrap gap-2"><button type="button" onClick={() => reviewCV(row, 'published')} className="rounded-lg bg-emerald-700 text-white px-4 py-2 text-xs">Approve & Publish</button><button type="button" onClick={() => reviewCV(row, 'changes_requested')} className="rounded-lg bg-orange-600 text-white px-4 py-2 text-xs">Request Corrections</button></div></div>)}</section>}
    </>}

    <section className="bg-white border rounded-xl p-5 space-y-4">
      <div className="flex items-center gap-3"><div className="rounded-full bg-slate-100 p-3"><UserRound className="w-5 h-5"/></div><div><h2 className="font-semibold">Account information</h2><p className="text-xs text-slate-500">Your school-issued identity is managed by the school and cannot be edited here.</p></div></div>
      <div className="grid sm:grid-cols-2 gap-4 text-sm"><ReadOnly label="Full name" value={profile?.full_name}/><ReadOnly label="Institutional email" value={profile?.email || user?.email}/><ReadOnly label="School ID" value={schoolId}/><ReadOnly label="Account type" value={profile?.role?.replaceAll('_', ' ')}/></div>
      <form onSubmit={savePhone} className="border-t pt-4 flex flex-col sm:flex-row sm:items-end gap-3"><label className="flex-1 text-sm font-medium">Phone number<input value={phone} onChange={e => setPhone(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal" placeholder="Add your current phone number"/></label><button disabled={savingPhone} className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm disabled:opacity-50">{savingPhone ? 'Saving…' : 'Save contact details'}</button></form>
    </section>

    <section className="bg-white border rounded-xl p-5 space-y-4"><div className="flex items-center gap-3"><div className="rounded-lg bg-slate-100 p-2"><KeyRound className="w-5 h-5"/></div><div><h2 className="font-semibold">Change password</h2><p className="text-xs text-slate-500">Use a unique password that you do not use for another account.</p></div></div><form onSubmit={changePassword} className="grid sm:grid-cols-2 gap-3"><label className="text-sm font-medium sm:col-span-2">Current password<input type="password" autoComplete="current-password" required value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal"/></label><label className="text-sm font-medium">New password<input type="password" autoComplete="new-password" minLength={8} required value={newPassword} onChange={e => setNewPassword(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal"/><span className="text-xs font-normal text-slate-500">At least 8 characters, one uppercase letter and one number.</span></label><label className="text-sm font-medium">Confirm new password<input type="password" autoComplete="new-password" required value={confirmNewPassword} onChange={e => setConfirmNewPassword(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal"/></label><button disabled={changingPassword} className="sm:col-span-2 rounded-lg bg-slate-900 text-white px-4 py-2.5 text-sm disabled:opacity-50">{changingPassword ? 'Updating password…' : 'Update password'}</button></form></section>

    <section className="bg-white border rounded-xl p-5 space-y-4"><div><h2 className="font-semibold">Upload essential documents</h2><p className="text-sm text-slate-500 mt-1">Accepted formats: PDF, JPG and PNG. Maximum 10 MB per file. Uploaded documents are private and are not displayed on the public staff CV.</p></div><form onSubmit={uploadDocument} className="grid sm:grid-cols-2 gap-3 items-end"><label className="text-sm font-medium">Document type<select value={docType} onChange={e => setDocType(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 bg-white">{DOCUMENT_TYPES.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="text-sm font-medium">Choose file<input id="profile-document-file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={e => setFile(e.target.files?.[0] || null)} className="mt-1 w-full text-sm"/></label><button disabled={uploading || !file} className="sm:col-span-2 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 text-white px-4 py-2.5 text-sm disabled:opacity-50"><Upload className="w-4 h-4"/>{uploading ? 'Uploading…' : 'Upload for verification'}</button></form></section>

    <section className="bg-white border rounded-xl p-5"><div className="flex items-center justify-between mb-4"><h2 className="font-semibold">My submitted documents</h2><span className="text-xs text-slate-500">{documents.length} document(s)</span></div>{loading ? <p className="text-sm text-slate-500">Loading documents…</p> : documents.length === 0 ? <div className="text-center py-8 text-slate-500"><FileText className="w-8 h-8 mx-auto mb-2"/><p className="text-sm">No documents uploaded yet.</p></div> : <div className="divide-y">{documents.map(doc => <div key={doc.id} className="py-3 flex items-center gap-3"><FileText className="w-5 h-5 text-slate-400 shrink-0"/><div className="min-w-0 flex-1"><p className="text-sm font-medium truncate">{doc.original_file_name}</p><p className="text-xs text-slate-500">{DOCUMENT_TYPES.find(x => x[0] === doc.document_type)?.[1] || doc.document_type} · {new Date(doc.created_at).toLocaleDateString()}</p>{doc.review_note && <p className="text-xs text-slate-600 mt-1">School note: {doc.review_note}</p>}</div><span className={`text-xs rounded-full px-2 py-1 capitalize ${doc.status === 'approved' ? 'bg-emerald-50 text-emerald-700' : doc.status === 'rejected' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>{doc.status === 'approved' ? <ShieldCheck className="inline w-3 h-3 mr-1"/> : doc.status === 'pending' ? <Clock className="inline w-3 h-3 mr-1"/> : <AlertCircle className="inline w-3 h-3 mr-1"/>}{doc.status}</span><button type="button" onClick={() => openDocument(doc)} className="p-2 rounded hover:bg-slate-100" title="Open document"><Download className="w-4 h-4"/></button></div>)}</div>}</section>

    {canReviewDocuments && <section className="bg-white border rounded-xl p-5"><div className="mb-4"><h2 className="font-semibold">Document verification queue</h2><p className="text-sm text-slate-500 mt-1">Review submitted supporting documents. Approval does not change the person's permanent school ID.</p></div>{documentQueue.length === 0 ? <p className="text-sm text-slate-500">No documents available for review.</p> : <div className="divide-y">{documentQueue.map(doc => <div key={doc.id} className="py-3 flex flex-wrap items-center gap-3"><FileText className="w-5 h-5 text-slate-400"/><div className="min-w-0 flex-1"><p className="text-sm font-medium">{doc.profiles?.full_name || 'User'} · {doc.original_file_name}</p><p className="text-xs text-slate-500">{doc.profiles?.role || 'Account'} · {DOCUMENT_TYPES.find(x => x[0] === doc.document_type)?.[1] || doc.document_type} · {new Date(doc.created_at).toLocaleDateString()}</p>{doc.review_note && <p className="text-xs text-slate-600">{doc.review_note}</p>}</div><span className="text-xs capitalize">{doc.status}</span><button type="button" onClick={() => openDocument(doc)} className="rounded border px-3 py-1.5 text-xs">View</button>{doc.status === 'pending' && <><button type="button" onClick={() => reviewDocument(doc, 'approved')} className="rounded bg-emerald-700 text-white px-3 py-1.5 text-xs">Approve</button><button type="button" onClick={() => reviewDocument(doc, 'rejected')} className="rounded bg-red-700 text-white px-3 py-1.5 text-xs">Reject</button></>}</div>)}</div>}</section>}
  </div>;
}

function CVCard({ number, title, icon: Icon, children }) {
  return <section className="bg-white border rounded-xl p-5 space-y-4"><div className="flex items-center gap-3"><div className="rounded-lg bg-slate-100 p-2"><Icon className="w-5 h-5 text-slate-700"/></div><div><p className="text-xs text-slate-400">{number}</p><h2 className="font-semibold text-slate-900">{title}</h2></div></div>{children}</section>;
}
function TextField({ label, value, onChange, placeholder }) { return <label className="text-sm font-medium text-slate-700">{label}<input value={value || ''} onChange={e => onChange(e.target.value)} placeholder={placeholder} className="mt-1 w-full border rounded-lg px-3 py-2.5 font-normal"/></label>; }
function ReadOnly({ label, value }) { return <div className="text-sm"><p className="text-slate-500">{label}</p><p className="font-semibold text-slate-900 mt-1 break-all">{value || 'Not assigned'}</p></div>; }
