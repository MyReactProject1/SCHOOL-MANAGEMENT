import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { formatDate } from '../../utils/formatters';
import EmptyState from '../../components/common/EmptyState';

export default function StudentAnnouncements() {
  const [items, setItems] = useState([]);

  useEffect(() => {
    supabase
      .from('announcements')
      .select('*')
      .order('created_at', { ascending: false })
      .then(({ data }) => setItems(data || []));
  }, []);

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">School Announcements</h1>
        <p className="text-sm text-slate-500">Latest circulars, notices, and academic updates.</p>
      </div>

      {items.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200">
          <EmptyState title="No Announcements" description="There are no notices posted at this time." />
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <div key={item.id} className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-bold text-slate-900">{item.title}</h3>
                <span className="text-xs text-slate-400">{formatDate(item.created_at)}</span>
              </div>
              <p className="text-sm text-slate-600 whitespace-pre-line">{item.content}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
