
import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import {
  Search, UserRound, ArrowLeft, Mail, Phone,
  MapPin, GraduationCap, BriefcaseBusiness,
  Award, Wrench, LoaderCircle, Users
} from 'lucide-react';

export default function StaffDirectory() {
  const { id } = useParams();

  const [staff, setStaff] = useState([]);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDirectory = async () => {
    setLoading(true);
    setError('');

    try {
      let query = supabase
        .from('staff_cv_profiles')
        .select('*')
        .eq('publication_status', 'published');

      if (id) {
        query = query.eq('profile_id', id).single();
      } else {
        query = query.order('full_name', { ascending: true });
      }

      const { data, error: queryError } = await query;

      if (queryError) throw queryError;

      if (id) {
        let photo = '';

        if (data.profile_photo_path) {
          const { data: signed } = await supabase.storage
            .from('staff-profile-photos')
            .createSignedUrl(data.profile_photo_path, 3600);

          photo = signed?.signedUrl || '';
        }

        setSelected({ ...data, photo_url: photo });

      } else {
        const rows = await Promise.all(
          (data || []).map(async item => {
            let photo = '';

            if (item.profile_photo_path) {
              const { data: signed } = await supabase.storage
                .from('staff-profile-photos')
                .createSignedUrl(item.profile_photo_path, 3600);

              photo = signed?.signedUrl || '';
            }

            return {
              ...item,
              photo_url: photo,
            };
          })
        );

        setStaff(rows);
      }

    } catch (err) {
      setError(
        err.message || 'Unable to load the staff directory.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelected(null);
    setStaff([]);
    loadDirectory();
  }, [id]);

  const filteredStaff = staff.filter(person => {
    const term = search.toLowerCase().trim();

    if (!term) return true;

    return [
      person.full_name,
      person.staff_id,
      person.designation,
      person.department,
      person.institutional_email,
      person.location,
    ].some(value =>
      String(value || '').toLowerCase().includes(term)
    );
  });

  if (loading) {
    return (
      <div className="py-16 text-center text-slate-500">
        <LoaderCircle className="w-7 h-7 animate-spin mx-auto mb-2" />
        Loading staff information...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 text-red-700 p-4 rounded-lg">
        {error}
      </div>
    );
  }

  if (id) {
    if (!selected) {
      return (
        <div className="bg-white border rounded-xl p-8 text-center">
          <UserRound className="w-10 h-10 mx-auto text-slate-400 mb-3" />
          <h2 className="font-semibold">Staff CV not available</h2>
          <p className="text-sm text-slate-500 mt-1">
            This profile may not have been published or may no longer be available.
          </p>
          <Link
            to="/staff-directory"
            className="inline-block mt-4 text-blue-700 text-sm"
          >
            Return to Staff Directory
          </Link>
        </div>
      );
    }

    return <StaffCV person={selected} />;
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">

      <div>
        <p className="text-sm text-slate-500">
          School personnel
        </p>

        <h1 className="text-2xl font-bold text-slate-900">
          Staff Directory
        </h1>

        <p className="text-sm text-slate-500 mt-1">
          Search and view verified professional staff profiles.
        </p>
      </div>

      <div className="bg-white border rounded-xl p-4 flex items-center gap-3">
        <Search className="w-5 h-5 text-slate-400" />

        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search staff name, Staff ID, designation or department..."
          className="flex-1 outline-none text-sm"
        />
      </div>

      <div className="flex justify-between items-center">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Users className="w-4 h-4" />
          {filteredStaff.length} published staff profile(s)
        </div>
      </div>

      {filteredStaff.length === 0 ? (
        <div className="bg-white border rounded-xl p-10 text-center">
          <UserRound className="w-10 h-10 mx-auto text-slate-300 mb-3" />
          <p className="font-medium">No staff profiles found</p>
          <p className="text-sm text-slate-500 mt-1">
            Try another name, Staff ID or department.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">

          {filteredStaff.map(person => (
            <Link
              key={person.profile_id}
              to={`/staff-directory/${person.profile_id}`}
              className="bg-white border rounded-xl overflow-hidden hover:shadow-md transition-shadow"
            >
              <div className="p-5 flex gap-4 items-center">

                <div className="w-20 h-24 rounded-lg overflow-hidden bg-slate-100 shrink-0 flex items-center justify-center">
                  {person.photo_url ? (
                    <img
                      src={person.photo_url}
                      alt={person.full_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <UserRound className="w-8 h-8 text-slate-400" />
                  )}
                </div>

                <div className="min-w-0">
                  <h2 className="font-semibold text-slate-900">
                    {person.full_name}
                  </h2>

                  <p className="text-sm text-slate-600 mt-1">
                    {person.designation || 'Staff'}
                  </p>

                  <p className="text-xs text-slate-500 mt-1">
                    {person.department || 'Department not specified'}
                  </p>

                  <p className="text-xs text-slate-500 mt-2">
                    {person.staff_id || 'Staff ID unavailable'}
                  </p>
                </div>

              </div>

              <div className="border-t px-5 py-3 flex justify-between items-center">
                <span className="text-xs text-emerald-700 font-medium">
                  Verified profile
                </span>

                <span className="text-xs text-blue-700 font-medium">
                  View CV →
                </span>
              </div>

            </Link>
          ))}

        </div>
      )}

    </div>
  );
}

function StaffCV({ person }) {
  const list = value =>
    Array.isArray(value) ? value : [];

  return (
    <div className="max-w-4xl mx-auto space-y-5">

      <Link
        to="/staff-directory"
        className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-blue-700"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Staff Directory
      </Link>

      <article className="bg-white border rounded-xl overflow-hidden">

        {/* CV HEADER */}
        <div className="bg-slate-900 text-white p-6 sm:p-8">

          <div className="flex flex-col sm:flex-row gap-6 items-center sm:items-start">

            <div className="w-32 h-36 bg-white/10 border border-white/20 rounded-lg overflow-hidden shrink-0 flex items-center justify-center">
              {person.photo_url ? (
                <img
                  src={person.photo_url}
                  alt={person.full_name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserRound className="w-12 h-12 text-slate-300" />
              )}
            </div>

            <div className="flex-1 text-center sm:text-left">
              <p className="text-xs tracking-widest uppercase text-slate-300">
                Professional Staff Curriculum Vitae
              </p>

              <h1 className="text-2xl sm:text-3xl font-bold mt-2">
                {person.full_name}
              </h1>

              <p className="text-slate-300 mt-2">
                {person.designation || 'Staff Member'}
              </p>

              <p className="text-sm text-slate-300 mt-3">
                Staff ID: {person.staff_id || 'Not available'}
              </p>

              <span className="inline-block mt-3 bg-emerald-600/20 text-emerald-200 rounded-full px-3 py-1 text-xs">
                Verified & Published
              </span>
            </div>

          </div>

        </div>

        <div className="p-5 sm:p-8 space-y-7">

          {/* CONTACT */}
          <CVSection title="Personal & Contact Information">
            <div className="grid sm:grid-cols-2 gap-4 text-sm">

              <Contact icon={Mail} value={person.institutional_email} />
              <Contact icon={Phone} value={person.public_phone} />
              <Contact icon={MapPin} value={person.location} />

              <div>
                <p className="text-xs text-slate-500">Department</p>
                <p className="font-medium">
                  {person.department || 'Not specified'}
                </p>
              </div>

            </div>
          </CVSection>

          {/* SUMMARY */}
          <CVSection title="Professional Summary">
            <p className="text-sm leading-7 text-slate-700 whitespace-pre-wrap">
              {person.professional_summary || 'No professional summary provided.'}
            </p>
          </CVSection>

          {/* EDUCATION */}
          <CVSection title="Educational Background">
            <CVList
              icon={GraduationCap}
              items={list(person.education)}
            />
          </CVSection>

          {/* EXPERIENCE */}
          <CVSection title="Employment & Work Experience">
            <CVList
              icon={BriefcaseBusiness}
              items={list(person.work_experience)}
            />
          </CVSection>

          {/* QUALIFICATIONS */}
          <CVSection title="Professional Qualifications & Training">
            <CVList
              icon={Award}
              items={list(person.professional_qualifications)}
            />
          </CVSection>

          {/* SKILLS */}
          <CVSection title="Skills & Competencies">
            <div className="flex flex-wrap gap-2">
              {list(person.skills).length ? (
                list(person.skills).map((skill, index) => (
                  <span
                    key={index}
                    className="bg-slate-100 text-slate-700 rounded-full px-3 py-2 text-xs"
                  >
                    {skill}
                  </span>
                ))
              ) : (
                <p className="text-sm text-slate-500">
                  No skills listed.
                </p>
              )}
            </div>
          </CVSection>

        </div>

        <div className="bg-slate-50 border-t px-6 py-4 text-xs text-slate-500 flex justify-between gap-3">
          <span>Official School Staff Directory</span>
          <span>Verified professional profile</span>
        </div>

      </article>

    </div>
  );
}

function CVSection({ title, children }) {
  return (
    <section className="space-y-3">
      <h2 className="font-bold text-slate-900 border-b pb-2">
        {title}
      </h2>
      {children}
    </section>
  );
}

function CVList({ icon: Icon, items }) {
  if (!items.length) {
    return (
      <p className="text-sm text-slate-500">
        No information provided.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((item, index) => (
        <div key={index} className="flex gap-3 items-start">
          <Icon className="w-4 h-4 text-slate-500 mt-1 shrink-0" />
          <p className="text-sm text-slate-700 whitespace-pre-wrap">
            {item}
          </p>
        </div>
      ))}
    </div>
  );
}

function Contact({ icon: Icon, value }) {
  if (!value) return null;

  return (
    <div className="flex gap-2 items-center text-slate-700">
      <Icon className="w-4 h-4 text-slate-400" />
      <span className="break-all">{value}</span>
    </div>
  );
}
