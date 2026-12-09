import React, { useEffect, useState } from 'react';
import { Trash2, RotateCcw } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { validateGradingCompleteness } from '../../lib/validators';
import { useAuditLog } from '../../hooks/useAuditLog';

const DEFAULT_NIGERIAN_GRADES = [
  { grade: 'A', min_score: 70, max_score: 100, remark: 'Excellent' },
  { grade: 'B', min_score: 60, max_score: 69.99, remark: 'Very Good' },
  { grade: 'C', min_score: 50, max_score: 59.99, remark: 'Good' },
  { grade: 'D', min_score: 45, max_score: 49.99, remark: 'Fair' },
  { grade: 'E', min_score: 40, max_score: 44.99, remark: 'Pass' },
  { grade: 'F', min_score: 0, max_score: 39.99, remark: 'Fail' },
];

export default function GradingAndAssessment() {
  const [activeVersion, setActiveVersion] = useState(null);
  const [scales, setScales] = useState([]);
  const [caList, setCaList] = useState([]);
  const [newScale, setNewScale] = useState({ grade: '', min_score: '', max_score: '', remark: '' });
  const [newCa, setNewCa] = useState({ name: '', max_score: '' });
  const { logAction } = useAuditLog();

  const loadData = async () => {
    if (!supabase) return;
    const { data: ver } = await supabase
      .from('grading_versions')
      .select('*')
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();

    setActiveVersion(ver || null);

    let scaleQuery = supabase.from('grading_scales').select('*').order('min_score', { ascending: false });
    if (ver?.id) {
      scaleQuery = scaleQuery.eq('version_id', ver.id);
    }

    const [{ data: g }, { data: c }] = await Promise.all([
      scaleQuery,
      supabase.from('ca_configurations').select('*').order('weight_order', { ascending: true }),
    ]);
    setScales(g || []);
    setCaList(c || []);
  };

  useEffect(() => {
    loadData();
  }, []);

  const persistNewGradingVersion = async (nextScales, label = 'Custom Grading Scale') => {
    const check = validateGradingCompleteness(nextScales);
    if (!check.valid) {
      alert(check.message);
      return false;
    }

    await supabase.from('grading_versions').update({ is_active: false }).eq('is_active', true);
    const { data: newVer, error: verErr } = await supabase
      .from('grading_versions')
      .insert({ version_name: `${label} (${new Date().toLocaleDateString()})`, is_active: true })
      .select()
      .single();

    if (verErr) {
      alert(verErr.message);
      return false;
    }

    await supabase.from('grading_scales').insert(
      nextScales.map((s) => ({
        version_id: newVer.id,
        grade: s.grade.trim(),
        min_score: Number(s.min_score),
        max_score: Number(s.max_score),
        remark: s.remark.trim(),
      }))
    );

    await logAction('UPDATE_GRADING_SCALE', 'grading_versions', newVer.id);
    await loadData();
    return true;
  };

  const addScale = async (e) => {
    e.preventDefault();
    const candidate = [
      ...scales,
      {
        grade: newScale.grade,
        min_score: Number(newScale.min_score),
        max_score: Number(newScale.max_score),
        remark: newScale.remark,
      },
    ];
    const ok = await persistNewGradingVersion(candidate);
    if (ok) {
      setNewScale({ grade: '', min_score: '', max_score: '', remark: '' });
    }
  };

  const removeScale = async (id) => {
    const remaining = scales.filter((s) => s.id !== id);
    await persistNewGradingVersion(remaining);
  };

  const restoreDefaults = async () => {
    await persistNewGradingVersion(DEFAULT_NIGERIAN_GRADES, 'Default Nigerian Grading Scale');
  };

  const totalAssessmentWeight = caList.reduce((sum, item) => sum + Number(item.max_score || 0), 0);

  const addCa = async (e) => {
    e.preventDefault();
    const added = Number(newCa.max_score);
    if (totalAssessmentWeight + added > 100) {
      alert(`Total assessment score cannot exceed 100 marks (current total: ${totalAssessmentWeight}).`);
      return;
    }
    await supabase.from('ca_configurations').insert({
      name: newCa.name.trim(),
      max_score: added,
      weight_order: caList.length + 1,
    });
    await logAction('ADD_ASSESSMENT_COMPONENT', 'ca_configurations', newCa.name);
    setNewCa({ name: '', max_score: '' });
    loadData();
  };

  const removeCa = async (id) => {
    await supabase.from('ca_configurations').delete().eq('id', id);
    loadData();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Grading & Assessment Configuration</h1>
        <p className="text-sm text-slate-500">
          Updates create a new grading version so previously published report cards remain unchanged.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-slate-800">Grading Scale</h2>
              {activeVersion && (
                <p className="text-xs text-slate-400">Active: {activeVersion.version_name}</p>
              )}
            </div>
            <button
              type="button"
              onClick={restoreDefaults}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-lg hover:bg-slate-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore Defaults</span>
            </button>
          </div>

          <form onSubmit={addScale} className="grid grid-cols-4 gap-2">
            <input
              type="text"
              required
              placeholder="Grade (A)"
              value={newScale.grade}
              onChange={(e) => setNewScale({ ...newScale, grade: e.target.value })}
              className="px-2.5 py-2 text-sm border rounded-lg"
            />
            <input
              type="number"
              step="0.01"
              required
              placeholder="Min"
              value={newScale.min_score}
              onChange={(e) => setNewScale({ ...newScale, min_score: e.target.value })}
              className="px-2.5 py-2 text-sm border rounded-lg"
            />
            <input
              type="number"
              step="0.01"
              required
              placeholder="Max"
              value={newScale.max_score}
              onChange={(e) => setNewScale({ ...newScale, max_score: e.target.value })}
              className="px-2.5 py-2 text-sm border rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Remark"
              value={newScale.remark}
              onChange={(e) => setNewScale({ ...newScale, remark: e.target.value })}
              className="px-2.5 py-2 text-sm border rounded-lg"
            />
            <button className="col-span-4 py-2 bg-primary text-white text-sm rounded-lg">
              Save New Grading Boundary
            </button>
          </form>

          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-slate-500">
                <th className="py-2">Grade</th>
                <th className="py-2">Range</th>
                <th className="py-2">Remark</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {scales.map((s) => (
                <tr key={s.id}>
                  <td className="py-2 font-bold">{s.grade}</td>
                  <td className="py-2">{s.min_score} – {s.max_score}</td>
                  <td className="py-2">{s.remark}</td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      onClick={() => removeScale(s.id)}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4 inline" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-800">Assessment Structure</h2>
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                totalAssessmentWeight === 100
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              Total: {totalAssessmentWeight} / 100 marks
            </span>
          </div>

          <form onSubmit={addCa} className="flex gap-2">
            <input
              type="text"
              required
              placeholder="e.g. First CA, Test, Exam"
              value={newCa.name}
              onChange={(e) => setNewCa({ ...newCa, name: e.target.value })}
              className="flex-1 px-3 py-2 text-sm border rounded-lg"
            />
            <input
              type="number"
              required
              min="1"
              max="100"
              placeholder="Marks"
              value={newCa.max_score}
              onChange={(e) => setNewCa({ ...newCa, max_score: e.target.value })}
              className="w-24 px-3 py-2 text-sm border rounded-lg"
            />
            <button className="px-4 py-2 bg-primary text-white text-sm rounded-lg">Add</button>
          </form>

          <ul className="divide-y text-sm">
            {caList.map((c) => (
              <li key={c.id} className="py-2.5 flex items-center justify-between">
                <span className="font-medium">{c.name}</span>
                <div className="flex items-center gap-3">
                  <span className="text-slate-500">{c.max_score} marks</span>
                  <button
                    type="button"
                    onClick={() => removeCa(c.id)}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
