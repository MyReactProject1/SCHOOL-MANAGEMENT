
import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import {
  UserRound, Upload, Save, Send, ShieldCheck, Clock,
  AlertCircle, KeyRound, GraduationCap, BriefcaseBusiness,
  Award, Wrench, Camera, Eye, RefreshCw
} from 'lucide-react';

const EMPTY_CV = {
  public_phone: '',
  location: '',
  professional_summary: '',
  education: '',
  work_experience: '',
  professional_qualifications: '',
  skills: '',
  profile_photo_path: '',
  publication_status: 'draft',
  review_note: null,
};

const toLines = (value) =>
  Array.isArray(value) ? value.join('\n') : '';

const fromLines = (value) =>
  value.split('\n').map(x => x.trim()).filter(Boolean);

export default function MyProfile() {
  const { user, profile, roles = [] } = useAuth();

  const canReview =
    roles.includes('principal') ||
    roles.includes('super_admin');

  const [cv, setCv] = useState(EMPTY_CV);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [reviewQueue, setReviewQueue] = useState([]);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const staffId =
    profile?.staff_id || 'Awaiting school assignment';

  const isStudent = profile?.role === 'student';

  const update = (field, value) => {
    setCv(previous => ({
      ...previous,
      [field]: value,
    }));
  };

  const loadCV = async () => {
    if (!user?.id || !supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);

    const { data, error: loadError } = await supabase
      .from('staff_cv_profiles')
      .select('*')
      .eq('profile_id', user.id)
      .maybeSingle();

    if (loadError) {
      setError(loadError.message);
      setLoading(false);
      return;
    }

    if (data) {
      setCv({
        ...EMPTY_CV,
        ...data,
        education: toLines(data.education),
        work_experience: toLines(data.work_experience),
        professional_qualifications:
          toLines(data.professional_qualifications),
        skills: toLines(data.skills),
      });

      if (data.profile_photo_path) {
        const { data: signed } = await supabase.storage
          .from('staff-profile-photos')
          .createSignedUrl(data.profile_photo_path, 3600);

        setPhotoPreview(signed?.signedUrl || '');
      }
    }

    if (canReview) {
      const { data: queue, error: queueError } = await supabase
        .from('staff_cv_profiles')
        .select('*')
        .eq('publication_status', 'submitted')
        .order('updated_at', { ascending: true });

      if (queueError) {
        setError(queueError.message);
      } else {
        setReviewQueue(queue || []);
      }
    }

    setLoading(false);
  };

  useEffect(() => {
    loadCV();
  }, [user?.id, canReview]);

  const uploadPhoto = async () => {
    if (!photoFile) return cv.profile_photo_path;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(photoFile.type)) {
      throw new Error('Use a JPG, PNG or WEBP passport photograph.');
    }

    if (photoFile.size > 5 * 1024 * 1024) {
      throw new Error('Passport photograph must not exceed 5 MB.');
    }

    const extension = photoFile.name.split('.').pop()?.toLowerCase() || 'jpg';

    const path =
      `${user.id}/${crypto.randomUUID()}.${extension}`;

    const { error: uploadError } = await supabase.storage
      .from('staff-profile-photos')
      .upload(path, photoFile, {
        contentType: photoFile.type,
        upsert: false,
      });

    if (uploadError) throw uploadError;

    return path;
  };

  const saveCV = async (event, submit = false) => {
    event?.preventDefault();

    setSaving(true);
    setSubmitting(submit);
    setError('');
    setMessage('');

    let uploadedPath = null;

    try {
      if (isStudent) {
        throw new Error('The staff CV builder is for employee accounts.');
      }

      if (!cv.professional_summary.trim()) {
        throw new Error('Please complete your professional summary.');
      }

      const photoPath = await uploadPhoto();

      if (photoPath !== cv.profile_photo_path) {
        uploadedPath = photoPath;
      }

      const payload = {
        profile_id: user.id,
        public_phone: cv.public_phone.trim(),
        location: cv.location.trim(),
        professional_summary: cv.professional_summary.trim(),
        education: fromLines(cv.education),
        work_experience: fromLines(cv.work_experience),
        professional_qualifications:
          fromLines(cv.professional_qualifications),
        skills: fromLines(cv.skills),
        profile_photo_path: photoPath || null,
      };

      const { data: existing } = await supabase
        .from('staff_cv_profiles')
        .select('profile_photo_path')
        .eq('profile_id', user.id)
        .maybeSingle();

      const { error: saveError } = await supabase
        .from('staff_cv_profiles')
        .upsert(payload, {
          onConflict: 'profile_id',
        });

      if (saveError) throw saveError;

      if (submit) {
        const { error: submitError } = await supabase
          .from('staff_cv_profiles')
          .update({
            publication_status: 'submitted',
          })
          .eq('profile_id', user.id);

        if (submitError) throw submitError;
      }

      const oldPhoto = existing?.profile_photo_path;

      if (oldPhoto && oldPhoto !== photoPath) {
        await supabase.storage
          .from('staff-profile-photos')
          .remove([oldPhoto]);
      }

      setPhotoFile(null);

      setMessage(
        submit
          ? 'Your CV has been submitted for school verification.'
          : 'Your CV has been saved successfully.'
      );

      await loadCV();

    } catch (err) {
      if (uploadedPath) {
        await supabase.storage
          .from('staff-profile-photos')
          .remove([uploadedPath]);
      }

      setError(err.message || 'Unable to save your CV.');

    } finally {
      setSaving(false);
      setSubmitting(false);
    }
  };

  const reviewCV = async (item, status) => {
    let note = '';

    if (status === 'changes_requested') {
      note = window.prompt(
        'Explain the corrections required:'
      ) || '';

      if (!note.trim()) return;
    }

    setError('');
    setMessage('');

    const { error: reviewError } = await supabase
      .from('staff_cv_profiles')
      .update({
        publication_status: status,
        review_note: note || null,
      })
      .eq('profile_id', item.profile_id);

    if (reviewError) {
      setError(reviewError.message);
    } else {
      setMessage(
        status === 'published'
          ? 'Staff CV approved and published.'
          : 'CV returned for corrections.'
      );

      await loadCV();
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();

    setError('');
    setMessage('');

    if (
      newPassword.length < 8 ||
      !/[A-Z]/.test(newPassword) ||
      !/[0-9]/.test(newPassword)
    ) {
      setError(
        'Password must contain at least 8 characters, one uppercase letter and one number.'
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Your passwords do not match.');
      return;
    }

    setChangingPassword(true);

    try {
      const { error: verifyError } =
        await supabase.auth.signInWithPassword({
          email: user.email,
          password: currentPassword,
        });

      if (verifyError) {
        throw new Error('Your current password is incorrect.');
      }

      const { error: updateError } =
        await supabase.auth.updateUser({
          password: newPassword,
        });

      if (updateError) throw updateError;

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMessage('Your password has been changed successfully.');

    } catch (err) {
      setError(err.message);
    } finally {
      setChangingPassword(false);
    }
  };

  const handlePhoto = (event) => {
    const selected = event.target.files?.[0];

    if (!selected) return;

    setPhotoFile(selected);
    setPhotoPreview(URL.createObjectURL(selected));
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-500">
        <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2" />
        Loading your professional profile...
      </div>
    );
  }

  if (isStudent) {
    return (
      <div className="bg-white border rounded-xl p-6">
        This CV builder is available to employee accounts.
      </div>
    );
  }

  const status = cv.publication_status || 'draft';

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-10">

      <div>
        <p className="text-sm text-slate-500">
          Employee professional record
        </p>

        <h1 className="text-2xl font-bold text-slate-900">
          My Professional CV
        </h1>

        <p className="text-sm text-slate-500 mt-1">
          Complete your professional information to create
          your searchable school staff profile.
        </p>
      </div>

      {message && (
        <div className="bg-emerald-50 text-emerald-800 rounded-lg p-3 text-sm">
          {message}
        </div>
      )}

      {error && (
        <div className="bg-red-50 text-red-700 rounded-lg p-3 text-sm">
          {error}
        </div>
      )}

      {/* CV HEADER AND PASSPORT */}
      <section className="bg-white border rounded-xl overflow-hidden">

        <div className="bg-slate-900 text-white p-6">
          <div className="flex flex-col sm:flex-row items-center gap-6">

            <div className="w-32 h-36 bg-white/10 border border-white/30 rounded-lg overflow-hidden flex items-center justify-center shrink-0">
              {photoPreview ? (
                <img
                  src={photoPreview}
                  alt="Staff passport"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="text-center text-slate-300">
                  <Camera className="w-9 h-9 mx-auto mb-2" />
                  <span className="text-xs">Passport photo</span>
                </div>
              )}
            </div>

            <div className="flex-1 text-center sm:text-left">
              <p className="text-xs uppercase tracking-widest text-slate-300">
                Professional Staff Curriculum Vitae
              </p>

              <h2 className="text-2xl font-bold mt-2">
                {profile?.full_name || 'Staff Name'}
              </h2>

              <p className="text-slate-300 mt-1">
                {profile?.designation || 'Staff Designation'}
              </p>

              <p className="text-sm text-slate-300 mt-3">
                Staff ID: {staffId}
              </p>

              <label className="inline-flex items-center gap-2 mt-4 bg-white text-slate-900 rounded-lg px-4 py-2 text-sm font-medium cursor-pointer hover:bg-slate-100">
                <Upload className="w-4 h-4" />
                {photoPreview ? 'Change passport photograph' : 'Upload passport photograph'}

                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handlePhoto}
                />
              </label>
            </div>

          </div>
        </div>

        <div className="p-5 flex flex-wrap justify-between gap-3">
          <div>
            <p className="text-xs text-slate-500">
              PUBLICATION STATUS
            </p>

            <span className={`inline-flex mt-1 rounded-full px-3 py-1 text-xs font-semibold capitalize ${
              status === 'published'
                ? 'bg-emerald-100 text-emerald-800'
                : status === 'submitted'
                ? 'bg-blue-100 text-blue-800'
                : status === 'changes_requested'
                ? 'bg-orange-100 text-orange-800'
                : 'bg-slate-100 text-slate-700'
            }`}>
              {status.replaceAll('_', ' ')}
            </span>
          </div>

          <p className="text-xs text-slate-500 self-center">
            Only published CVs appear in the staff directory.
          </p>
        </div>

        {cv.review_note && (
          <div className="mx-5 mb-5 bg-orange-50 text-orange-800 p-3 rounded-lg text-sm">
            <strong>School review note:</strong> {cv.review_note}
          </div>
        )}

      </section>

      <form onSubmit={(event) => saveCV(event, false)} className="space-y-5">

        {/* PERSONAL INFORMATION */}
        <section className="bg-white border rounded-xl p-5 space-y-4">
          <SectionHeading icon={UserRound} number="01" title="Personal & Contact Information" />

          <div className="grid sm:grid-cols-2 gap-4">

            <ReadOnly label="Full name" value={profile?.full_name} />
            <ReadOnly label="Staff identification number" value={staffId} />
            <ReadOnly label="Institutional email" value={profile?.email || user?.email} />
            <ReadOnly label="Designation" value={profile?.designation} />

            <Field
              label="Professional contact phone"
              value={cv.public_phone}
              onChange={v => update('public_phone', v)}
              placeholder="Phone number to display on your CV"
            />

            <Field
              label="City / Location"
              value={cv.location}
              onChange={v => update('location', v)}
              placeholder="e.g. City, State"
            />

          </div>

          <p className="text-xs text-slate-500">
            Your name, Staff ID, institutional email and designation
            come from your official school account. Contact details
            entered here may appear on your published CV.
          </p>
        </section>

        {/* PROFESSIONAL SUMMARY */}
        <section className="bg-white border rounded-xl p-5 space-y-4">
          <SectionHeading icon={UserRound} number="02" title="Professional Summary" />

          <textarea
            rows={5}
            value={cv.professional_summary}
            onChange={e => update('professional_summary', e.target.value)}
            className="w-full border rounded-lg p-3 text-sm"
            placeholder="Write a professional summary describing your experience, expertise, teaching philosophy and career achievements..."
          />
        </section>

        {/* EDUCATION */}
        <section className="bg-white border rounded-xl p-5 space-y-4">
          <SectionHeading icon={GraduationCap} number="03" title="Educational Background" />

          <p className="text-xs text-slate-500">
            Enter one qualification per line. Format:
            Qualification | Institution | Year
          </p>

          <textarea
            rows={5}
            value={cv.education}
            onChange={e => update('education', e.target.value)}
            className="w-full border rounded-lg p-3 text-sm"
            placeholder={'B.Ed Mathematics | University Name | 2020\nNCE | College Name | 2016'}
          />
        </section>

        {/* EXPERIENCE */}
        <section className="bg-white border rounded-xl p-5 space-y-4">
          <SectionHeading icon={BriefcaseBusiness} number="04" title="Employment & Work Experience" />

          <p className="text-xs text-slate-500">
            Enter one position per line. Format:
            Position | Organisation | Duration | Responsibilities
          </p>

          <textarea
            rows={6}
            value={cv.work_experience}
            onChange={e => update('work_experience', e.target.value)}
            className="w-full border rounded-lg p-3 text-sm"
            placeholder={'Mathematics Teacher | ABC College | 2020–2024 | Teaching and assessment\nSenior Teacher | XYZ School | 2024–Present | Curriculum development'}
          />
        </section>

        {/* PROFESSIONAL QUALIFICATIONS */}
        <section className="bg-white border rounded-xl p-5 space-y-4">
          <SectionHeading icon={Award} number="05" title="Professional Qualifications & Training" />

          <p className="text-xs text-slate-500">
            Enter one qualification or training certificate per line.
          </p>

          <textarea
            rows={4}
            value={cv.professional_qualifications}
            onChange={e => update('professional_qualifications', e.target.value)}
            className="w-full border rounded-lg p-3 text-sm"
            placeholder={'Professional teaching certificate\nClassroom management training\nEducational leadership workshop'}
          />
        </section>

        {/* SKILLS */}
        <section className="bg-white border rounded-xl p-5 space-y-4">
          <SectionHeading icon={Wrench} number="06" title="Skills & Competencies" />

          <p className="text-xs text-slate-500">
            Enter one skill per line.
          </p>

          <textarea
            rows={4}
            value={cv.skills}
            onChange={e => update('skills', e.target.value)}
            className="w-full border rounded-lg p-3 text-sm"
            placeholder={'Classroom management\nMicrosoft Office\nStudent assessment\nCommunication\nLeadership'}
          />
        </section>

        {/* ACTIONS */}
        <div className="bg-white border rounded-xl p-5 flex flex-col sm:flex-row gap-3 justify-between">

          <button
            type="submit"
            disabled={saving}
            className="inline-flex justify-center items-center gap-2 rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving && !submitting ? 'Saving...' : 'Save CV Draft'}
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={(event) => saveCV(event, true)}
            className="inline-flex justify-center items-center gap-2 rounded-lg bg-slate-900 text-white px-5 py-3 text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Submitting...' : 'Submit for Verification'}
          </button>

        </div>

      </form>

      {/* PASSWORD */}
      <section className="bg-white border rounded-xl p-5 space-y-4">
        <SectionHeading icon={KeyRound} number="07" title="Account Security" />

        <form onSubmit={changePassword} className="grid sm:grid-cols-2 gap-3">

          <input
            type="password"
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={e => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="border rounded-lg p-3 text-sm"
          />

          <input
            type="password"
            required
            autoComplete="new-password"
            value={newPassword}
            onChange={e => setNewPassword(e.target.value)}
            placeholder="New password"
            className="border rounded-lg p-3 text-sm"
          />

          <input
            type="password"
            required
            autoComplete="new-password"
            value={confirmPassword}
            onChange={e => setConfirmPassword(e.target.value)}
            placeholder="Confirm new password"
            className="border rounded-lg p-3 text-sm sm:col-span-2"
          />

          <button
            disabled={changingPassword}
            className="rounded-lg bg-slate-900 text-white px-4 py-3 text-sm sm:col-span-2 disabled:opacity-50"
          >
            {changingPassword ? 'Updating...' : 'Change Password'}
          </button>

        </form>
      </section>

      {/* REVIEW QUEUE */}
      {canReview && (
        <section className="bg-white border rounded-xl p-5 space-y-4">

          <SectionHeading icon={ShieldCheck} number="08" title="Staff CV Verification" />

          {reviewQueue.length === 0 ? (
            <p className="text-sm text-slate-500">
              No CVs are waiting for verification.
            </p>
          ) : reviewQueue.map(item => (
            <div
              key={item.profile_id}
              className="border rounded-lg p-4 space-y-3"
            >
              <div className="flex justify-between gap-3">
                <div>
                  <p className="font-semibold">{item.full_name}</p>
                  <p className="text-xs text-slate-500">
                    {item.staff_id || 'No Staff ID'} · {item.designation || 'Staff'}
                  </p>
                </div>

                <span className="text-xs text-blue-700 bg-blue-50 rounded-full px-3 py-1 h-fit">
                  Submitted
                </span>
              </div>

              <p className="text-sm text-slate-600">
                {item.professional_summary}
              </p>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => reviewCV(item, 'published')}
                  className="bg-emerald-700 text-white rounded-lg px-4 py-2 text-xs"
                >
                  Approve & Publish
                </button>

                <button
                  onClick={() => reviewCV(item, 'changes_requested')}
                  className="bg-orange-600 text-white rounded-lg px-4 py-2 text-xs"
                >
                  Request Corrections
                </button>
              </div>
            </div>
          ))}

        </section>
      )}

    </div>
  );
}

function SectionHeading({ icon: Icon, number, title }) {
  return (
    <div className="flex items-center gap-3">
      <div className="rounded-lg bg-slate-100 p-2">
        <Icon className="w-5 h-5 text-slate-700" />
      </div>

      <div>
        <p className="text-xs text-slate-400">{number}</p>
        <h2 className="font-semibold text-slate-900">{title}</h2>
      </div>
    </div>
  );
}

function Field({ label, value, onChange, placeholder }) {
  return (
    <label className="text-sm font-medium text-slate-700">
      {label}
      <input
        value={value || ''}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="mt-1 w-full border rounded-lg px-3 py-2.5 font-normal"
      />
    </label>
  );
}

function ReadOnly({ label, value }) {
  return (
    <div className="text-sm">
      <p className="text-slate-500">{label}</p>
      <p className="font-semibold text-slate-900 mt-1">
        {value || 'Not assigned'}
      </p>
    </div>
  );
}
