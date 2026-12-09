import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import DataTable from '../../components/common/DataTable';
import { formatDate } from '../../utils/formatters';

export default function AuditLogs() {
  const [logs, setLogs] = useState([]);

  useEffect(() => {
    supabase
      .from('audit_logs')
      .select('*, profiles(full_name)')
      .order('created_at', { ascending: false })
      .limit(200)
      .then(({ data }) => setLogs(data || []));
  }, []);

  const columns = [
    { header: 'Timestamp', render: (r) => formatDate(r.created_at) },
    { header: 'User', render: (r) => r.profiles?.full_name || 'System' },
    { header: 'Action', accessor: 'action' },
    { header: 'Entity', accessor: 'entity' },
    { header: 'Entity ID', accessor: 'entity_id' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">System Audit Logs</h1>
        <p className="text-sm text-slate-500">Chronological trail of administrative actions across the system.</p>
      </div>
      <DataTable columns={columns} data={logs} searchPlaceholder="Filter audit logs..." />
    </div>
  );
}
