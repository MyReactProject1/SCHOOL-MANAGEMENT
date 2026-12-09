import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Shield, FileSpreadsheet, ClipboardList, Users, ArrowRight } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import Badge from '../../components/common/Badge';

export default function TeacherDashboard() {
  const { profile, formMasterClasses, teachingAssignments } = useAuth();
  const { activeSession, activeTerm } = useAcademicContext();

  const [classCounts, setClassCounts] = useState({});
  const [courseCounts, setCourseCounts] = useState({});

  // Filter assignments for the active session (or show all if no active session set yet)
  const activeFmClasses = React.useMemo(() => {
    if (!activeSession?.id) return formMasterClasses;
    const filtered = formMasterClasses.filter((fm) => fm.session_id === activeSession.id);
    return filtered.length > 0 ? filtered : formMasterClasses;
  }, [formMasterClasses, activeSession]);

  const activeTeaching = React.useMemo(() => {
    if (!activeSession?.id) return teachingAssignments;
    const filtered = teachingAssignments.filter((tsa) => tsa.session_id === activeSession.id);
    return filtered.length > 0 ? filtered : teachingAssignments;
  }, [teachingAssignments, activeSession]);

  useEffect(() => {
    if (!supabase) return;
    async function loadCounts() {
      const cMap = {};
      for (const fm of activeFmClasses) {
        const { count } = await supabase
          .from('students')
          .select('*', { count: 'exact', head: true })
          .eq('current_class_id', fm.class_id)
          .eq('status', 'active');
        cMap[fm.class_id] = count || 0;
      }
      setClassCounts(cMap);

      const subMap = {};
      for (const tsa of activeTeaching) {
        const { data: stRows } = await supabase
          .from('students')
          .select('id')
          .eq('current_class_id', tsa.class_id)
          .eq('status', 'active');
        const stIds = (stRows || []).map((s) => s.id);
        if (stIds.length > 0) {
          const { count } = await supabase
            .from('student_courses')
            .select('*', { count: 'exact', head: true })
            .eq('subject_id', tsa.subject_id)
            .eq('session_id', tsa.session_id)
            .in('student_id', stIds);
          subMap[`${tsa.class_id}:${tsa.subject_id}`] = count || 0;
        } else {
          subMap[`${tsa.class_id}:${tsa.subject_id}`] = 0;
        }
      }
      setCourseCounts(subMap);
    }
    loadCounts();
  }, [activeFmClasses, activeTeaching]);

  return (
    <div className="space-y-6">
      {/* Teacher Profile Banner */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">{profile?.full_name || 'Teacher Portal'}</h1>
            <Badge variant="neutral">{profile?.staff_id || 'Staff'}</Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            {profile?.designation || 'Academic Staff'} • {profile?.email}
          </p>
        </div>
        <div className="text-right text-xs text-slate-500">
          <p className="font-semibold text-slate-800">{activeSession?.name || 'Current Session'}</p>
          <p>{activeTerm?.name || 'Current Term'}</p>
        </div>
      </div>

      {/* SECTION A: FORM MASTER CLASS (CLASS ADMINISTRATION) */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-primary" />
            <div>
              <h2 className="font-bold text-slate-900">My Form Master Class (Class Administration)</h2>
              <p className="text-xs text-slate-500">
                View class broadsheets (read-only) and record Form Master remarks on student report cards.
              </p>
            </div>
          </div>
        </div>

        {activeFmClasses.length === 0 ? (
          <div className="p-4 rounded-lg bg-slate-50 border border-dashed text-xs text-slate-500">
            You are not currently assigned as a Form Master for any class.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeFmClasses.map((fm) => (
              <div
                key={fm.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-4"
              >
                <div>
                  <span className="text-xs font-semibold uppercase text-primary">Form Master</span>
                  <h3 className="text-lg font-bold text-slate-900">{fm.classes?.name}</h3>
                  <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    <span>{classCounts[fm.class_id] ?? 0} Active Students</span>
                  </p>
                </div>
                <Link
                  to={`/teacher/form-class?classId=${fm.class_id}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:opacity-90"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>Open Class & Remarks</span>
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* SECTION B: SUBJECTS & CLASSES ASSIGNED TO TEACH */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 space-y-4">
        <div className="flex items-center gap-2.5">
          <BookOpen className="w-5 h-5 text-primary" />
          <div>
            <h2 className="font-bold text-slate-900">My Teaching Subjects & Classes</h2>
            <p className="text-xs text-slate-500">
              Select a class and subject below to enter Continuous Assessment (CA) and Examination scores.
            </p>
          </div>
        </div>

        {activeTeaching.length === 0 ? (
          <div className="p-4 rounded-lg bg-slate-50 border border-dashed text-xs text-slate-500">
            No subjects or classes have been assigned to your teaching profile yet. Contact the Principal.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeTeaching.map((tsa) => {
              const enrolledCount = courseCounts[`${tsa.class_id}:${tsa.subject_id}`] ?? 0;
              return (
                <div
                  key={tsa.id}
                  className="p-4 rounded-xl border border-slate-200 hover:border-primary/50 transition-colors flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="neutral">{tsa.classes?.name}</Badge>
                      <span className="text-xs text-slate-400">{tsa.subjects?.code || ''}</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-2">{tsa.subjects?.name}</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Enrolled Course Students: <strong>{enrolledCount}</strong>
                    </p>
                  </div>

                  <Link
                    to={`/teacher/gradebook?classId=${tsa.class_id}&subjectId=${tsa.subject_id}`}
                    className="inline-flex items-center justify-center gap-1.5 w-full py-2 bg-primary text-white text-xs font-semibold rounded-lg hover:opacity-90"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Enter Grades</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
