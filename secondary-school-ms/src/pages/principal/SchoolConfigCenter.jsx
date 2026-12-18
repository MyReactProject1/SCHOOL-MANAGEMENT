import React, { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useSchool } from '../../contexts/SchoolContext';
import ImageUploader from '../../components/common/ImageUploader';
import { useAuditLog } from '../../hooks/useAuditLog';

export default function SchoolConfigCenter() {
  const { settings, branding, reloadSchool } = useSchool();
  const [infoForm, setInfoForm] = useState(settings);
  const [brandForm, setBrandForm] = useState(branding);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const { logAction } = useAuditLog();

  useEffect(() => {
    setInfoForm(settings);
    setBrandForm(branding);
  }, [settings, branding]);

  const template = brandForm.report_card_template || {
    heading: 'TERMLY ACADEMIC REPORT SHEET',
    showAttendance: true,
    showRemarks: true,
    showStamp: true,
    showSignature: true,
  };

  const updateTemplate = (key, value) => {
    setBrandForm({
      ...brandForm,
      report_card_template: { ...template, [key]: value },
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!supabase) return;
    setSaving(true);
    setMessage('');
    try {
      const infoPayload = {
        school_name: infoForm.school_name,
        motto: infoForm.motto,
        address: infoForm.address,
        email: infoForm.email,
        phone: infoForm.phone,
        phone_secondary: infoForm.phone_secondary,
        website: infoForm.website,
        principal_name: infoForm.principal_name,
        registration_number: infoForm.registration_number,
        school_history: infoForm.school_history,
        admission_prefix: infoForm.admission_prefix || 'SCH',
        receipt_prefix: infoForm.receipt_prefix || 'RCT',
        next_term_resumption: infoForm.next_term_resumption || null,
        updated_at: new Date().toISOString(),
      };

      if (infoForm.id) {
        await supabase.from('school_settings').update(infoPayload).eq('id', infoForm.id);
      } else {
        await supabase.from('school_settings').insert(infoPayload);
      }

      const brandPayload = {
        primary_color: brandForm.primary_color,
        secondary_color: brandForm.secondary_color,
        accent_color: brandForm.accent_color,
        logo_url: brandForm.logo_url,
        stamp_url: brandForm.stamp_url,
        signature_url: brandForm.signature_url,
        report_card_template: template,
        updated_at: new Date().toISOString(),
      };

      if (brandForm.id) {
        await supabase.from('school_branding').update(brandPayload).eq('id', brandForm.id);
      } else {
        await supabase.from('school_branding').insert(brandPayload);
      }

      await logAction('UPDATE_SCHOOL_CONFIG', 'school_settings', infoForm.id || 'singleton');
      await reloadSchool();
      setMessage('School information, branding, and report card settings saved successfully.');
    } catch (err) {
      setMessage(`Error: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">School Configuration Center</h1>
        <p className="text-sm text-slate-500">
          Customize school details, theme colors, stamp, signature, and report card layout without modifying code.
        </p>
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {message}
        </div>
      )}

      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <h2 className="font-semibold text-slate-800">A. General School Information</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">School Name *</label>
            <input
              type="text"
              required
              value={infoForm.school_name || ''}
              onChange={(e) => setInfoForm({ ...infoForm, school_name: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">School Motto</label>
            <input
              type="text"
              value={infoForm.motto || ''}
              onChange={(e) => setInfoForm({ ...infoForm, motto: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Principal's Full Name</label>
            <input
              type="text"
              value={infoForm.principal_name || ''}
              onChange={(e) => setInfoForm({ ...infoForm, principal_name: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Registration / Approval Number</label>
            <input
              type="text"
              value={infoForm.registration_number || ''}
              onChange={(e) => setInfoForm({ ...infoForm, registration_number: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Official Email</label>
            <input
              type="email"
              value={infoForm.email || ''}
              onChange={(e) => setInfoForm({ ...infoForm, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Website</label>
            <input
              type="text"
              value={infoForm.website || ''}
              onChange={(e) => setInfoForm({ ...infoForm, website: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Primary Telephone</label>
            <input
              type="text"
              value={infoForm.phone || ''}
              onChange={(e) => setInfoForm({ ...infoForm, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Secondary Telephone</label>
            <input
              type="text"
              value={infoForm.phone_secondary || ''}
              onChange={(e) => setInfoForm({ ...infoForm, phone_secondary: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Admission Number Prefix</label>
            <input
              type="text"
              value={infoForm.admission_prefix || ''}
              onChange={(e) => setInfoForm({ ...infoForm, admission_prefix: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Receipt Number Prefix</label>
            <input
              type="text"
              value={infoForm.receipt_prefix || ''}
              onChange={(e) => setInfoForm({ ...infoForm, receipt_prefix: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">School Address</label>
          <input
            type="text"
            value={infoForm.address || ''}
            onChange={(e) => setInfoForm({ ...infoForm, address: e.target.value })}
            className="w-full px-3 py-2 text-sm border rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">School History & Profile</label>
          <textarea
            rows={3}
            value={infoForm.school_history || ''}
            onChange={(e) => setInfoForm({ ...infoForm, school_history: e.target.value })}
            className="w-full px-3 py-2 text-sm border rounded-lg"
          />
        </div>
      </div>

      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <h2 className="font-semibold text-slate-800">B. School Colours & Official Assets</h2>
        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-slate-600 mb-1">Primary Colour</label>
            <input
              type="color"
              value={brandForm.primary_color || '#1e3a8a'}
              onChange={(e) => setBrandForm({ ...brandForm, primary_color: e.target.value })}
              className="h-10 w-full rounded cursor-pointer"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Secondary Colour</label>
            <input
              type="color"
              value={brandForm.secondary_color || '#0f172a'}
              onChange={(e) => setBrandForm({ ...brandForm, secondary_color: e.target.value })}
              className="h-10 w-full rounded cursor-pointer"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Accent Colour</label>
            <input
              type="color"
              value={brandForm.accent_color || '#d97706'}
              onChange={(e) => setBrandForm({ ...brandForm, accent_color: e.target.value })}
              className="h-10 w-full rounded cursor-pointer"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <ImageUploader
            label="School Logo"
            currentUrl={brandForm.logo_url}
            onUploaded={(url) => setBrandForm({ ...brandForm, logo_url: url })}
          />
          <ImageUploader
            label="Official School Stamp"
            currentUrl={brandForm.stamp_url}
            onUploaded={(url) => setBrandForm({ ...brandForm, stamp_url: url })}
          />
          <ImageUploader
            label="Principal's Signature"
            currentUrl={brandForm.signature_url}
            onUploaded={(url) => setBrandForm({ ...brandForm, signature_url: url })}
          />
        </div>
      </div>

      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <h2 className="font-semibold text-slate-800">C. Report Card Layout & Resumption Settings</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Report Card Heading</label>
            <input
              type="text"
              value={template.heading || ''}
              onChange={(e) => updateTemplate('heading', e.target.value)}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Next Term Resumption Date</label>
            <input
              type="date"
              value={infoForm.next_term_resumption || ''}
              onChange={(e) => setInfoForm({ ...infoForm, next_term_resumption: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={template.showAttendance !== false}
              onChange={(e) => updateTemplate('showAttendance', e.target.checked)}
            />
            <span>Show Attendance</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={template.showRemarks !== false}
              onChange={(e) => updateTemplate('showRemarks', e.target.checked)}
            />
            <span>Show Remarks</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={template.showStamp !== false}
              onChange={(e) => updateTemplate('showStamp', e.target.checked)}
            />
            <span>Show School Stamp</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={template.showSignature !== false}
              onChange={(e) => updateTemplate('showSignature', e.target.checked)}
            />
            <span>Show Signature</span>
          </label>
        </div>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="px-6 py-2.5 bg-primary text-white text-sm font-semibold rounded-lg hover:opacity-90 disabled:opacity-50"
      >
        {saving ? 'Saving Changes...' : 'Save School Configuration'}
      </button>
    </form>
  );
}
