import React from 'react';
import { Inbox } from 'lucide-react';

export default function EmptyState({ title = 'No Data', description = 'Nothing to display yet.' }) {
  return (
    <div className="py-12 px-4 text-center">
      <Inbox className="w-10 h-10 text-slate-300 mx-auto mb-3" />
      <h4 className="text-sm font-semibold text-slate-800">{title}</h4>
      <p className="text-xs text-slate-500 mt-1">{description}</p>
    </div>
  );
}
