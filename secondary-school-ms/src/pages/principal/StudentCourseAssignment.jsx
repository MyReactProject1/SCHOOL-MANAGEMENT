import React, { useEffect, useState } from 'react';
import { BookMarked, CheckSquare, Layers } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import { sortStudentsAlphabetically, getStudentFullName } from '../../utils/formatters';
import Modal from '../../components/common/Modal';
import Badge from '../../components/common/Badge';

export default function StudentCourseAssignment() {
  const { user } = useAuth();
  const { activeSession } = useAcademicContext();
  const { logAction } = useAuditLog();

  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [classes, setClasses] = useState([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [subjects, setSubjects] = useState([]);
  const [classSubjects, setClassSubjects] = useState([]);

  const [students, setStudents] = useState([]);
  const [studentCourseMap, setStudentCourseMap] = useState({}); // student_id -> Set(subject_id)

  // Bulk assign modal
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkSubjectIds, setBulkSubjectIds] = useState([]);
  const [savingBulk, setSavingBulk] = useState(false);

  // Individual student modal
  const [editingStudent, setEditingStudent] = useState(null);
  const [individualSubjectIds, setIndividualSubjectIds] = useState([]);
  const [savingSingle, setSavingSingle] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    Promise.all([
      supabase.from('academic_sessions').select('*').order('created_at', { ascending: false }),
      supabase.from('classes').select('*').order('level_order'),
      supabase.from('subjects').select('*').order('name'),
      supabase.from('class_subjects').select('*'),
    ]).then(([{ data: sess }, { data: cls }, { data: subs }, { data: cs }]) => {
      setSessions(sess || []);
      setClasses(cls || []);
      setSubjects(subs || []);
      setClassSubjects(cs || []);
    });
  }, []);

  useEffect(() => {
    if (activeSession?.id && !selectedSessionId) {
      setSelectedSessionId(activeSession.id);
    }
  }, [activeSession, selectedSessionId]);

  const loadClassStudentsAndCourses = async () => {
    if (!supabase || !selectedClassId || !selectedSessionId) {
      setStudents([]);
      setStudentCourseMap({});
      return;
    }

    const { data: stList } = await supabase
      .from('students')
      .select('id, admission_number, first_name, middle_name, last_name, status')
      .eq('current_class_id', selectedClassId)
      .eq('status', 'active')
      .order('first_name');

    const activeStudents = sortStudentsAlphabetically(stList || []);
    setStudents(activeStudents);

    if (activeStudents.length === 0) {
      setStudentCourseMap({});
      return;
    }

    const studentIds = activeStudents.map((s) => s.id);
    const { data: scRows } = await supabase
      .from('student_courses')
      .select('student_id, subject_id')
      .eq('session_id', selectedSessionId)
      .in('student_id', studentIds);

    const map = {};
    for (const s of activeStudents) {
      map[s.id] = new Set();
    }
    for (const row of scRows || []) {
      if (!map[row.student_id]) map[row.student_id] = new Set();
      map[row.student_id].add(row.subject_id);
    }
    setStudentCourseMap(map);
  };

  useEffect(() => {
    loadClassStudentsAndCourses();
  }, [selectedClassId, selectedSessionId]);

  const openBulkModal = () => {
    const defaultIds = classSubjects
      .filter((cs) => cs.class_id === selectedClassId)
      .map((cs) => cs.subject_id);
    setBulkSubjectIds(defaultIds);
    setBulkModalOpen(true);
  };

  const handleBulkSave = async (e) => {
    e.preventDefault();
    if (!selectedSessionId || !selectedClassId || students.length === 0 || bulkSubjectIds.length === 0) {
      alert('Select at least one subject to assign to the students.');
      return;
    }
    setSavingBulk(true);
    try {
      const rows = [];
      for (const st of students) {
        for (const subId of bulkSubjectIds) {
          rows.push({
            student_id: st.id,
            subject_id: subId,
            session_id: selectedSessionId,
            assigned_by: user?.id || null,
          });
        }
      }

      const { error } = await supabase
        .from('student_courses')
        .upsert(rows, { onConflict: 'student_id,subject_id,session_id' });

      if (error) throw error;

      await logAction('BULK_ASSIGN_STUDENT_COURSES', 'student_courses', selectedClassId, {
        students_count: students.length,
        subjects_count: bulkSubjectIds.length,
      });
      setBulkModalOpen(false);
      loadClassStudentsAndCourses();
    } catch (err) {
      alert(err.message);
    } finally {
      setSavingBulk(false);
    }
  };

  const openStudentModal = (student) => {
    const currentSet = studentCourseMap[student.id] || new Set();
    setEditingStudent(student);
    setIndividualSubjectIds(Array.from(currentSet));
  };

  const handleSingleStudentSave = async (e) => {
    e.preventDefault();
    if (!editingStudent || !selectedSessionId) return;
    setSavingSingle(true);
    try {
      // Remove unchecked courses for this student & session
      const existingSet = studentCourseMap[editingStudent.id] || new Set();
      const toRemove = Array.from(existingSet).filter((id) => !individualSubjectIds.includes(id));

      if (toRemove.length > 0) {
        await supabase
          .from('student_courses')
          .delete()
          .eq('student_id', editingStudent.id)
          .eq('session_id', selectedSessionId)
          .in('subject_id', toRemove);
      }

      if (individualSubjectIds.length > 0) {
        const rows = individualSubjectIds.map((subId) => ({
          student_id: editingStudent.id,
          subject_id: subId,
          session_id: selectedSessionId,
          assigned_by: user?.id || null,
        }));
        const { error } = await supabase
          .from('student_courses')
          .upsert(rows, { onConflict: 'student_id,subject_id,session_id' });
        if (error) throw error;
      }

      await logAction('ASSIGN_INDIVIDUAL_COURSES', 'student_courses', editingStudent.id, {
        subjects_count: individualSubjectIds.length,
      });
      setEditingStudent(null);
      loadClassStudentsAndCourses();
    } catch (err) {
      alert(err.message);
    } finally {
      setSavingSingle(false);
    }
  };

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Student Course Assignment</h1>
          <p className="text-sm text-slate-500">
            Assign core and elective courses to individual students or bulk-assign to an entire class.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedSessionId}
            onChange={(e) => setSelectedSessionId(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg bg-white"
          >
            <option value="">Select Session</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} {s.is_active ? '(Active)' : ''}
              </option>
            ))}
          </select>

          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="px-3 py-2 text-sm border rounded-lg bg-white"
          >
            <option value="">Select Class</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          {selectedClassId && students.length > 0 && (
            <button
              type="button"
              onClick={openBulkModal}
              className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:opacity-90"
            >
              <Layers className="w-4 h-4" />
              <span>Bulk Assign Class Courses</span>
            </button>
          )}
        </div>
      </div>

      {!selectedClassId ? (
        <div className="bg-white p-10 rounded-xl border border-slate-200 text-center text-sm text-slate-500">
          Select a class above to view students and assign their subjects.
        </div>
      ) : students.length === 0 ? (
        <div className="bg-white p-10 rounded-xl border border-slate-200 text-center text-sm text-slate-500">
          No active students found in the selected class.
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b text-left text-xs uppercase text-slate-500">
                  <th className="py-3 px-4">Admission No</th>
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Assigned Courses</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {students.map((st) => {
                  const assignedIds = Array.from(studentCourseMap[st.id] || []);
                  return (
                    <tr key={st.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">{st.admission_number}</td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {st.first_name} {st.middle_name || ''} {st.last_name}
                      </td>
                      <td className="py-3 px-4">
                        {assignedIds.length === 0 ? (
                          <Badge variant="warning">No courses assigned</Badge>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {assignedIds.map((subId) => {
                              const sub = subjectMap.get(subId);
                              return (
                                <span
                                  key={subId}
                                  className="px-2 py-0.5 rounded bg-primary/10 text-primary text-xs font-medium"
                                >
                                  {sub?.name || 'Subject'}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openStudentModal(st)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:opacity-90"
                        >
                          <BookMarked className="w-3.5 h-3.5" />
                          <span>Assign Courses ({assignedIds.length})</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Bulk Assign Modal */}
      <Modal
        isOpen={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
        title={`Bulk Assign Courses to All ${students.length} Students`}
      >
        <form onSubmit={handleBulkSave} className="space-y-4">
          <p className="text-xs text-slate-500">
            Select the courses to assign to every active student in this class for the selected session.
          </p>
          <div className="max-h-72 overflow-y-auto border rounded-lg p-3 space-y-2">
            {subjects.map((sub) => {
              const checked = bulkSubjectIds.includes(sub.id);
              return (
                <label key={sub.id} className="flex items-center justify-between text-sm py-1 px-2 rounded hover:bg-slate-50">
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setBulkSubjectIds((prev) =>
                          checked ? prev.filter((id) => id !== sub.id) : [...prev, sub.id]
                        )
                      }
                    />
                    <span>{sub.name}</span>
                  </span>
                  <span className="text-xs text-slate-400">{sub.code || sub.category}</span>
                </label>
              );
            })}
          </div>
          <button
            type="submit"
            disabled={savingBulk}
            className="w-full py-2.5 bg-primary text-white rounded-lg text-sm font-semibold"
          >
            {savingBulk ? 'Assigning Courses...' : `Assign ${bulkSubjectIds.length} Course(s) to Class`}
          </button>
        </form>
      </Modal>

      {/* Individual Student Modal */}
      <Modal
        isOpen={Boolean(editingStudent)}
        onClose={() => setEditingStudent(null)}
        title={
          editingStudent
            ? `Courses for ${editingStudent.first_name} ${editingStudent.last_name} (${editingStudent.admission_number})`
            : 'Assign Courses'
        }
      >
        <form onSubmit={handleSingleStudentSave} className="space-y-4">
          <p className="text-xs text-slate-500">
            Check or uncheck the exact subjects offered by this student. Only enrolled students appear in the subject teacher's gradebook.
          </p>
          <div className="max-h-72 overflow-y-auto border rounded-lg p-3 space-y-2">
            {subjects.map((sub) => {
              const checked = individualSubjectIds.includes(sub.id);
              return (
                <label key={sub.id} className="flex items-center justify-between text-sm py-1 px-2 rounded hover:bg-slate-50">
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setIndividualSubjectIds((prev) =>
                          checked ? prev.filter((id) => id !== sub.id) : [...prev, sub.id]
                        )
                      }
                    />
                    <span>{sub.name}</span>
                  </span>
                  <span className="text-xs text-slate-400">{sub.code || sub.category}</span>
                </label>
              );
            })}
          </div>
          <button
            type="submit"
            disabled={savingSingle}
            className="w-full py-2.5 bg-primary text-white rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            <CheckSquare className="w-4 h-4" />
            <span>{savingSingle ? 'Saving...' : `Save Student Courses (${individualSubjectIds.length})`}</span>
          </button>
        </form>
      </Modal>
    </div>
  );
}
