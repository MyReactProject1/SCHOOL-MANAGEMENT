
import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import {
  UserRound,
  Upload,
  FileText,
  ShieldCheck,
  Clock,
  AlertCircle,
  Download,
  KeyRound
} from 'lucide-react';

const DOCUMENT_TYPES = [
  ['profile_photo', 'Passport photograph'],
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

export default function MyProfile() {
  const { user, profile, roles = [], refreshProfile } = useAuth();

  const canReview =
    roles.includes('super_admin') ||
    roles.includes('principal') ||
    roles.includes('student_admin');

  const [phone, setPhone] = useState(profile?.phone || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const [documents, setDocuments] = useState([]);
  const [reviewQueue, setReviewQueue] = useState([]);
  const [docType, setDocType] = useState('government_id');
  const [file, setFile] = useState(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadDocuments = async () => {
    if (!supabase || !user?.id) {
      setLoading(false);
      return;
    }

    const { data, error: loadError } = await supabase
      .from('user_documents')
      .select(
        'id, document_type, original_file_name, status, review_note, created_at, storage_path'
      )
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (loadError) {
      setError(loadError.message);
    } else {
      setDocuments(data || []);
    }

    if (canReview) {
      let reviewQuery = supabase
        .from('user_documents')
        .select(
          'id,user_id,document_type,original_file_name,status,review_note,created_at,storage_path,profiles!user_documents_user_id_fkey(full_name,role,staff_id,student_id,admission_number)'
        )
        .order('created_at', { ascending: false })
        .limit(100);

      if (
        roles.includes('student_admin') &&
        !roles.includes('principal') &&
        !roles.includes('super_admin')
      ) {
        reviewQuery = reviewQuery.eq('profiles.role', 'student');
      }

      const { data: queue, error: queueError } = await reviewQuery;

      if (!queueError) {
        setReviewQueue(queue || []);
      }
    }

    setLoading(false);
  };

  useEffect(() => {
    loadDocuments();
  }, [user?.id, canReview, roles.join(',')]);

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
        'Use at least 8 characters, including one uppercase letter and one number.'
      );
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setError('The new passwords do not match.');
      return;
    }

    if (!currentPassword) {
      setError('Enter your current password to continue.');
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
      setConfirmNewPassword('');

      setMessage('Your password has been changed successfully.');

      await refreshProfile();
    } catch (err) {
      setError(err.message || 'Unable to change password.');
    } finally {
      setChangingPassword(false);
    }
  };

  const savePhone = async (event) => {
    event.preventDefault();

    setSaving(true);
    setError('');
    setMessage('');

    try {
      const { error: saveError } = await supabase.rpc(
        'update_my_contact_details',
        {
          p_phone: phone.trim() || null,
        }
      );

      if (saveError) throw saveError;

      setMessage('Your contact details have been updated.');
      await refreshProfile();
    } catch (err) {
      setError(err.message || 'Unable to update contact details.');
    } finally {
      setSaving(false);
    }
  };

  const uploadDocument = async (event) => {
    event.preventDefault();

    if (!file) {
      setError('Choose a document first.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError('Each document must be 10 MB or smaller.');
      return;
    }

    const allowed = [
      'application/pdf',
      'image/jpeg',
      'image/png',
    ];

    if (!allowed.includes(file.type)) {
      setError('Upload a PDF, JPG or PNG file.');
      return;
    }

    setUploading(true);
    setError('');
    setMessage('');

    try {
      const safeName = file.name.replace(
        /[^a-zA-Z0-9._-]/g,
        '_'
      );

      const path = `${user.id}/${crypto.randomUUID()}-${safeName}`;

      const { error: storageError } = await supabase.storage
        .from('user-documents')
        .upload(path, file, {
          contentType: file.type,
          upsert: false,
        });

      if (storageError) throw storageError;

      const { error: rowError } = await supabase
        .from('user_documents')
        .insert({
          user_id: user.id,
          document_type: docType,
          storage_path: path,
          original_file_name: file.name,
          mime_type: file.type,
          file_size: file.size,
        });

      if (rowError) {
        await supabase.storage
          .from('user-documents')
          .remove([path]);

        throw rowError;
      }

      setMessage(
        'Document uploaded and submitted for school verification.'
      );

      setFile(null);

      // FIX: Clear the file input without optional chaining
      // on the left side of an assignment.
      const fileInput = document.getElementById(
        'profile-document-file'
      );

      if (fileInput) {
        fileInput.value = '';
      }

      await loadDocuments();
    } catch (err) {
      setError(err.message || 'Unable to upload document.');
    } finally {
      setUploading(false);
    }
  };

  const reviewDocument = async (doc, status) => {
    const note =
      status === 'rejected'
        ? window.prompt(
            'Please provide a reason for rejecting this document:'
          )
        : window.prompt('Optional verification note:');

    if (status === 'rejected' && !note?.trim()) {
      return;
    }

    setError('');
    setMessage('');

    const { error: reviewError } = await supabase
      .from('user_documents')
      .update({
        status,
        review_note: note?.trim() || null,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', doc.id);

    if (reviewError) {
      setError(reviewError.message);
    } else {
      setMessage(`Document ${status}.`);
      await loadDocuments();
    }
  };

  const openDocument = async (doc) => {
    const { data, error: signedError } = await supabase.storage
      .from('user-documents')
      .createSignedUrl(doc.storage_path, 60);

    if (signedError) {
      setError(signedError.message);
    } else {
      window.open(
        data.signedUrl,
        '_blank',
        'noopener,noreferrer'
      );
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">

      {/* PAGE HEADER */}
      <div>
        <p className="text-sm text-slate-500">
          Account settings
        </p>

        <h1 className="text-2xl font-bold text-slate-900">
          My Profile & Documents
        </h1>

        <p className="text-sm text-slate-600 mt-1">
          Keep your contact information current and submit
          documents for school verification.
        </p>
      </div>

      {message && (
        <div className="rounded-lg bg-emerald-50 text-emerald-800 p-3 text-sm">
          {message}
        </div>
      )}

      {error && (
        <div className="rounded-lg bg-red-50 text-red-700 p-3 text-sm">
          {error}
        </div>
      )}

      {/* ACCOUNT INFORMATION */}
      <section className="bg-white border rounded-xl p-5 space-y-4">

        <div className="flex items-center gap-3">
          <div className="rounded-full bg-slate-100 p-3">
            <UserRound className="w-5 h-5" />
          </div>

          <div>
            <h2 className="font-semibold">
              Account information
            </h2>

            <p className="text-xs text-slate-500">
              Your school-issued identity is managed by the
              school and cannot be edited here.
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4 text-sm">

          <div>
            <p className="text-slate-500">Full name</p>
            <p className="font-medium">
              {profile?.full_name || '—'}
            </p>
          </div>

          <div>
            <p className="text-slate-500">
              Institutional email
            </p>
            <p className="font-medium break-all">
              {profile?.email || user?.email || '—'}
            </p>
          </div>

          <div>
            <p className="text-slate-500">School ID</p>
            <p className="font-semibold">
              {profile?.staff_id ||
                profile?.student_id ||
                profile?.admission_number ||
                'Assigned by school'}
            </p>
          </div>

          <div>
            <p className="text-slate-500">Account type</p>
            <p className="font-medium capitalize">
              {profile?.role?.replaceAll('_', ' ') || '—'}
            </p>
          </div>

        </div>

        <form
          onSubmit={savePhone}
          className="border-t pt-4 flex flex-col sm:flex-row sm:items-end gap-3"
        >
          <label className="flex-1 text-sm font-medium">
            Phone number

            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1 w-full rounded-lg border px-3 py-2 font-normal"
              placeholder="Add your current phone number"
            />
          </label>

          <button
            disabled={saving}
            className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save contact details'}
          </button>
        </form>

      </section>

      {/* CHANGE PASSWORD */}
      <section className="bg-white border rounded-xl p-5 space-y-4">

        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-slate-100 p-2">
            <KeyRound className="w-5 h-5" />
          </div>

          <div>
            <h2 className="font-semibold">
              Change password
            </h2>

            <p className="text-xs text-slate-500">
              Use a unique password that you do not use for another account.
            </p>
          </div>
        </div>

        <form
          onSubmit={changePassword}
          className="grid sm:grid-cols-2 gap-3"
        >

          <label className="text-sm font-medium sm:col-span-2">
            Current password

            <input
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border px-3 py-2 font-normal"
            />
          </label>

          <label className="text-sm font-medium">
            New password

            <input
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border px-3 py-2 font-normal"
            />

            <span className="text-xs font-normal text-slate-500">
              At least 8 characters, one uppercase letter and one number.
            </span>
          </label>

          <label className="text-sm font-medium">
            Confirm new password

            <input
              type="password"
              autoComplete="new-password"
              required
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border px-3 py-2 font-normal"
            />
          </label>

          <button
            disabled={changingPassword}
            className="sm:col-span-2 rounded-lg bg-slate-900 text-white px-4 py-2.5 text-sm disabled:opacity-50"
          >
            {changingPassword
              ? 'Updating password…'
              : 'Update password'}
          </button>

        </form>

      </section>

      {/* UPLOAD DOCUMENTS */}
      <section className="bg-white border rounded-xl p-5 space-y-4">

        <div>
          <h2 className="font-semibold">
            Upload essential documents
          </h2>

          <p className="text-sm text-slate-500 mt-1">
            Accepted formats: PDF, JPG and PNG.
            Maximum 10 MB per file. Uploaded documents are private.
          </p>
        </div>

        <form
          onSubmit={uploadDocument}
          className="grid sm:grid-cols-2 gap-3 items-end"
        >

          <label className="text-sm font-medium">
            Document type

            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="mt-1 w-full rounded-lg border px-3 py-2 bg-white"
            >
              {DOCUMENT_TYPES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium">
            Choose file

            <input
              id="profile-document-file"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={(e) =>
                setFile(e.target.files?.[0] || null)
              }
              className="mt-1 w-full text-sm"
            />
          </label>

          <button
            disabled={uploading || !file}
            className="sm:col-span-2 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 text-white px-4 py-2.5 text-sm disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />

            {uploading
              ? 'Uploading…'
              : 'Upload for verification'}
          </button>

        </form>

      </section>

      {/* MY DOCUMENTS */}
      <section className="bg-white border rounded-xl p-5">

        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold">
            My submitted documents
          </h2>

          <span className="text-xs text-slate-500">
            {documents.length} document(s)
          </span>
        </div>

        {loading ? (
          <p className="text-sm text-slate-500">
            Loading documents…
          </p>
        ) : documents.length === 0 ? (
          <div className="text-center py-8 text-slate-500">
            <FileText className="w-8 h-8 mx-auto mb-2" />

            <p className="text-sm">
              No documents uploaded yet.
            </p>
          </div>
        ) : (
          <div className="divide-y">

            {documents.map((doc) => (
              <div
                key={doc.id}
                className="py-3 flex items-center gap-3"
              >
                <FileText className="w-5 h-5 text-slate-400 shrink-0" />

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">
                    {doc.original_file_name}
                  </p>

                  <p className="text-xs text-slate-500">
                    {DOCUMENT_TYPES.find(
                      (x) => x[0] === doc.document_type
                    )?.[1] || doc.document_type}
                    {' · '}
                    {new Date(doc.created_at).toLocaleDateString()}
                  </p>

                  {doc.review_note && (
                    <p className="text-xs text-slate-600 mt-1">
                      School note: {doc.review_note}
                    </p>
                  )}
                </div>

                <span
                  className={`text-xs rounded-full px-2 py-1 capitalize ${
                    doc.status === 'approved'
                      ? 'bg-emerald-50 text-emerald-700'
                      : doc.status === 'rejected'
                      ? 'bg-red-50 text-red-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {doc.status === 'approved' ? (
                    <ShieldCheck className="inline w-3 h-3 mr-1" />
                  ) : doc.status === 'pending' ? (
                    <Clock className="inline w-3 h-3 mr-1" />
                  ) : (
                    <AlertCircle className="inline w-3 h-3 mr-1" />
                  )}

                  {doc.status}
                </span>

                <button
                  onClick={() => openDocument(doc)}
                  className="p-2 rounded hover:bg-slate-100"
                  title="Open document"
                >
                  <Download className="w-4 h-4" />
                </button>

              </div>
            ))}

          </div>
        )}

      </section>

      {/* DOCUMENT VERIFICATION QUEUE */}
      {canReview && (
        <section className="bg-white border rounded-xl p-5">

          <div className="mb-4">
            <h2 className="font-semibold">
              Document verification queue
            </h2>

            <p className="text-sm text-slate-500 mt-1">
              Review submitted documents. Approval confirms
              that the school has checked the uploaded file;
              it does not change the person's school ID.
            </p>
          </div>

          {reviewQueue.length === 0 ? (
            <p className="text-sm text-slate-500">
              No documents available for review.
            </p>
          ) : (
            <div className="divide-y">

              {reviewQueue.map((doc) => (
                <div
                  key={doc.id}
                  className="py-3 flex flex-wrap items-center gap-3"
                >
                  <FileText className="w-5 h-5 text-slate-400" />

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {doc.profiles?.full_name || 'User'}
                      {' · '}
                      {doc.original_file_name}
                    </p>

                    <p className="text-xs text-slate-500">
                      {doc.profiles?.role || 'Account'}
                      {' · '}
                      {DOCUMENT_TYPES.find(
                        (x) => x[0] === doc.document_type
                      )?.[1] || doc.document_type}
                      {' · '}
                      {new Date(doc.created_at).toLocaleDateString()}
                    </p>

                    {doc.review_note && (
                      <p className="text-xs text-slate-600">
                        {doc.review_note}
                      </p>
                    )}
                  </div>

                  <span className="text-xs capitalize">
                    {doc.status}
                  </span>

                  <button
                    onClick={() => openDocument(doc)}
                    className="rounded border px-3 py-1.5 text-xs"
                  >
                    View
                  </button>

                  {doc.status === 'pending' && (
                    <>
                      <button
                        onClick={() =>
                          reviewDocument(doc, 'approved')
                        }
                        className="rounded bg-emerald-700 text-white px-3 py-1.5 text-xs"
                      >
                        Approve
                      </button>

                      <button
                        onClick={() =>
                          reviewDocument(doc, 'rejected')
                        }
                        className="rounded bg-red-700 text-white px-3 py-1.5 text-xs"
                      >
                        Reject
                      </button>
                    </>
                  )}

                </div>
              ))}

            </div>
          )}

        </section>
      )}

    </div>
  );
}
