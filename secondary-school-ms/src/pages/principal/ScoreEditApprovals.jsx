import React, { useEffect, useState, useMemo } from 'react';
import {
  CheckCircle2,
  XCircle,
  Lock,
  Unlock,
  Clock,
  Search,
  AlertTriangle,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useAuditLog } from '../../hooks/useAuditLog';
import { formatDate, getStudentFullName } from '../../utils/formatters';
import Badge from '../../components/common/Badge';
import EmptyState from '../../components/common/EmptyState';

export default function ScoreEditApprovals() {
  const { user } = useAuth();
  const { logAction } = useAuditLog();

  const [requests, setRequests] = useState([]);
  const [caComponents, setCaComponents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [reviewNotes, setReviewNotes] = useState({});
  const [processingId, setProcessingId] = useState(null);

  const loadRequests = async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const [{ data: reqData }, { data: comps }] = await Promise.all([
        supabase
          .from('score_edit_requests')
          .select(`
            *,
            teacher:profiles!score_edit_requests_teacher_id_fkey(id, full_name, staff_id, email),
            reviewer:profiles!score_edit_requests_reviewed_by_fkey(id, full_name),
            student:students(id, admission_number, first_name, middle_name, last_name),
            classes(id, name),
            subjects(id, name, code),
            academic_sessions(id, name),
            academic_terms(id, name)
          `)
          .order('created_at', { ascending: false }),
        supabase.from('ca_configurations').select('*').order('weight_order'),
      ]);

      setRequests(reqData || []);
      setCaComponents(
        comps && comps.length > 0
          ? comps
          : [
              { id: 'ca1', name: '1st CA', max_score: 10 },
              { id: 'ca2', name: '2nd CA', max_score: 10 },
              { id: 'exam', name: 'Examination', max_score: 80 },
            ]
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const handleDecision = async (reqItem, decision) => {
    if (!supabase || !user?.id) return;
    setProcessingId(reqItem.id);
    const note = (reviewNotes[reqItem.id] || '').trim();

    try {
      if (decision === 'approved') {
        // 1. Unlock the specific result row so the teacher can edit it once
        const { error: resErr } = await supabase
          .from('results')
          .update({
            edit_unlocked: true,
            is_locked: false,
            unlocked_by: user.id,
            unlocked_at: new Date().toISOString(),
          })
          .eq('id', reqItem.result_id);

        if (resErr) throw resErr;
      } else {
        // Ensure result remains strictly locked on rejection
        await supabase
          .from('results')
          .update({
            edit_unlocked: false,
            is_locked: true,
          })
          .eq('id', reqItem.result_id);
      }

      // 2. Update request status
      const { error: reqErr } = await supabase
        .from('score_edit_requests')
        .update({
          status: decision,
          review_note: note || null,
          reviewed_by: user.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', reqItem.id);

      if (reqErr) throw reqErr;

      await logAction(
        decision === 'approved' ? 'PRINCIPAL_APPROVE_SCORE_EDIT' : 'PRINCIPAL_REJECT_SCORE_EDIT',
        'score_edit_requests',
        reqItem.id,
        {
          student_id: reqItem.student_id,
          subject_id: reqItem.subject_id,
          teacher_id: reqItem.teacher_id,
          review_note: note || null,
        }
      );

      await loadRequests();
    } catch (err) {
      alert(err.message);
    } finally {
      setProcessingId(null);
    }
  };

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      const stName = getStudentFullName(r.student).toLowerCase();
      const adm = String(r.student?.admission_number || '').toLowerCase();
      const teacherName = String(r.teacher?.full_name || '').toLowerCase();
      const subName = String(r.subjects?.name || '').toLowerCase();
      const clsName = String(r.classes?.name || '').toLowerCase();
      return (
        stName.includes(q) ||
        adm.includes(q) ||
        teacherName.includes(q) ||
        subName.includes(q) ||
        clsName.includes(q)
      );
    });
  }, [requests, statusFilter, searchQuery]);

  const counts = useMemo(() => {
    return {
      pending: requests.filter((r) => r.status === 'pending').length,
      approved: requests.filter((r) => r.status === 'approved').length,
      completed: requests.filter((r) => r.status === 'completed').length,
      rejected: requests.filter((r) => r.status === 'rejected').length,
      all: requests.length,
    };
  }, [requests]);

  const formatScoreBreakdown = (caScores, examScore, totalScore) => {
    if (!caScores && examScore === null && totalScore === null) return 'Not specified';
    const parts = caComponents.map((comp) => {
      const val = caScores?.[comp.id];
      return `${comp.name}: ${val !== undefined && val !== '' ? val : '—'}`;
    });
    return `${parts.join(' | ')} → Total: ${totalScore ?? '—'}`;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Score Edit Approval Requests</h1>
        <p className="text-sm text-slate-500">
          Course teachers cannot modify already-submitted scores unless you approve their edit request here.
        </p>
      </div>

      {/* Filter Tabs & Search */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'pending', label: `Pending (${counts.pending})` },
            { key: 'approved', label: `Approved / Unlocked (${counts.approved})` },
            { key: 'completed', label: `Completed (${counts.completed})` },
            { key: 'rejected', label: `Rejected (${counts.rejected})` },
            { key: 'all', label: `All (${counts.all})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                statusFilter === tab.key
                  ? 'bg-primary text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search student, teacher, subject..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {loading ? (
        <div className="bg-white p-10 rounded-xl border text-center text-sm text-slate-500">
          Loading score edit requests...
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200">
          <EmptyState
            title="No score edit requests in this view"
            description="When a course teacher requests permission to edit an already-submitted score, it will appear here for your approval."
          />
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRequests.map((req) => {
            const studentFullName = getStudentFullName(req.student);
            const isPending = req.status === 'pending';

            return (
              <div
                key={req.id}
                className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-base text-slate-900">{studentFullName}</h3>
                      <span className="font-mono text-xs text-slate-500">
                        ({req.student?.admission_number})
                      </span>
                      <Badge
                        variant={
                          req.status === 'pending'
                            ? 'warning'
                            : req.status === 'approved' || req.status === 'completed'
                            ? 'success'
                            : 'danger'
                        }
                      >
                        {req.status === 'pending'
                          ? 'Awaiting Principal Approval'
                          : req.status === 'approved'
                          ? 'Approved — Teacher Unlocked'
                          : req.status === 'completed'
                          ? 'Edit Completed & Re-Locked'
                          : 'Rejected'}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Class: <strong>{req.classes?.name}</strong> • Subject:{' '}
                      <strong>{req.subjects?.name}</strong> • Session:{' '}
                      <strong>{req.academic_sessions?.name}</strong> ({req.academic_terms?.name})
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Requested by: <strong>{req.teacher?.full_name}</strong>
                      {req.teacher?.staff_id ? ` (${req.teacher.staff_id})` : ''} on{' '}
                      {formatDate(req.created_at)}
                    </p>
                  </div>
                </div>

                {/* Score Comparison & Reason */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="font-semibold text-slate-500 uppercase block mb-1">
                      Current Locked Score
                    </span>
                    <p className="font-mono text-slate-900 font-semibold">
                      {formatScoreBreakdown(
                        req.current_ca_scores,
                        req.current_exam_score,
                        req.current_total_score
                      )}
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200">
                    <span className="font-semibold text-amber-800 uppercase block mb-1">
                      Teacher's Proposed New Score
                    </span>
                    <p className="font-mono text-amber-950 font-semibold">
                      {req.proposed_total_score !== null && req.proposed_total_score !== undefined
                        ? formatScoreBreakdown(
                            req.proposed_ca_scores,
                            req.proposed_exam_score,
                            req.proposed_total_score
                          )
                        : 'Teacher will enter corrected score once unlocked'}
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                  <span className="font-semibold text-slate-700">Reason for Edit Request: </span>
                  <span className="text-slate-800">{req.reason}</span>
                </div>

                {isPending ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t">
                    <input
                      type="text"
                      placeholder="Optional Principal note (e.g. Approved after verifying exam script)..."
                      value={reviewNotes[req.id] ?? ''}
                      onChange={(e) =>
                        setReviewNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      className="flex-1 min-w-[240px] px-3 py-2 text-xs border rounded-lg"
                    />

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={processingId === req.id}
                        onClick={() => handleDecision(req, 'rejected')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-600 text-white text-xs font-semibold rounded-lg hover:bg-red-700 disabled:opacity-50"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Reject Request</span>
                      </button>

                      <button
                        type="button"
                        disabled={processingId === req.id}
                        onClick={() => handleDecision(req, 'approved')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <Unlock className="w-4 h-4" />
                        <span>
                          {processingId === req.id ? 'Processing...' : 'Approve & Unlock Score'}
                        </span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span>
                      Reviewed by <strong>{req.reviewer?.full_name || 'Principal'}</strong> on{' '}
                      {formatDate(req.reviewed_at)}
                    </span>
                    {req.review_note && (
                      <span className="italic text-slate-600">Note: "{req.review_note}"</span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
