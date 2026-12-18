import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import { formatNaira } from '../../utils/formatters';

export default function FeeConfiguration() {
  const { activeSession, activeTerm } = useAcademicContext();
  const [categories, setCategories] = useState([]);
  const [classes, setClasses] = useState([]);
  const [structures, setStructures] = useState([]);
  const [newCategory, setNewCategory] = useState('');
  const [form, setForm] = useState({ class_id: '', category_id: '', amount: '' });

  const loadData = async () => {
    const [{ data: cat }, { data: cls }, { data: str }] = await Promise.all([
      supabase.from('fee_categories').select('*'),
      supabase.from('classes').select('*').order('level_order'),
      supabase.from('fee_structures').select('*, classes(name), fee_categories(name)'),
    ]);
    setCategories(cat || []);
    setClasses(cls || []);
    setStructures(str || []);
  };

  useEffect(() => {
    loadData();
  }, []);

  const addCategory = async (e) => {
    e.preventDefault();
    if (!newCategory.trim()) return;
    await supabase.from('fee_categories').insert({ name: newCategory.trim() });
    setNewCategory('');
    loadData();
  };

  const addStructure = async (e) => {
    e.preventDefault();
    if (!activeSession || !activeTerm) return;
    await supabase.from('fee_structures').insert({
      class_id: form.class_id,
      category_id: form.category_id,
      session_id: activeSession.id,
      term_id: activeTerm.id,
      amount: Number(form.amount),
    });
    setForm({ class_id: '', category_id: '', amount: '' });
    loadData();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Fee Configuration</h1>
        <p className="text-sm text-slate-500">Define fee categories and assign termly amounts per class.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <h2 className="font-semibold text-slate-800">Fee Categories</h2>
          <form onSubmit={addCategory} className="flex gap-2">
            <input
              type="text"
              placeholder="e.g. Tuition Fee"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className="flex-1 px-3 py-2 text-sm border rounded-lg"
            />
            <button className="px-4 py-2 bg-primary text-white text-sm rounded-lg">Add</button>
          </form>
          <ul className="divide-y text-sm">
            {categories.map((c) => <li key={c.id} className="py-2">{c.name}</li>)}
          </ul>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <h2 className="font-semibold text-slate-800">Class Fee Structure</h2>
          <form onSubmit={addStructure} className="space-y-3">
            <select
              required
              value={form.class_id}
              onChange={(e) => setForm({ ...form, class_id: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            >
              <option value="">Select Class</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select
              required
              value={form.category_id}
              onChange={(e) => setForm({ ...form, category_id: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            >
              <option value="">Select Fee Category</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input
              type="number"
              required
              placeholder="Amount (₦)"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              className="w-full px-3 py-2 text-sm border rounded-lg"
            />
            <button className="w-full py-2 bg-primary text-white text-sm font-semibold rounded-lg">
              Assign Fee
            </button>
          </form>

          <ul className="divide-y text-sm pt-2">
            {structures.map((s) => (
              <li key={s.id} className="py-2 flex justify-between">
                <span>{s.classes?.name} — {s.fee_categories?.name}</span>
                <span className="font-semibold">{formatNaira(s.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
