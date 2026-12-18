import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, X, MessageSquare, Check } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';

export default function MessageNotifications() {
  const { user, roles } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const seen = useRef(new Set());
  const initialized = useRef(false);
  const timer = useRef(null);

  const messagePath = () => {
    if (roles.includes('super_admin')) return '/super-admin/staff-messages';
    if (roles.includes('principal')) return '/principal/staff-messages';
    if (roles.includes('finance_admin')) return '/finance/staff-messages';
    if (roles.includes('student_admin')) return '/student-admin/staff-messages';
    if (roles.includes('teacher')) return '/teacher/messages';
    if (roles.includes('student')) return '/student/messages';
    return '/staff/messages';
  };

  const loadUnread = useCallback(async (announce = false) => {
    if (!supabase || !user?.id) return;
    const { data, error } = await supabase
      .from('staff_messages')
      .select('id,sender_id,subject,body,created_at,sender:profiles!staff_messages_sender_id_fkey(full_name)')
      .eq('recipient_id', user.id)
      .is('read_at', null)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) return;
    const rows = data || [];
    if (announce && initialized.current) {
      const fresh = rows.filter((row) => !seen.current.has(row.id));
      if (fresh.length) {
        const newest = fresh[0];
        setToast(newest);
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setToast(null), 9000);
      }
    }
    rows.forEach((row) => seen.current.add(row.id));
    setItems(rows);
    initialized.current = true;
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || !supabase) return undefined;
    initialized.current = false;
    seen.current.clear();
    loadUnread(false);
    const channel = supabase
      .channel(`dashboard-message-alerts-${user.id}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'staff_messages',
        filter: `recipient_id=eq.${user.id}`,
      }, (payload) => {
        const row = payload.new;
        if (!row?.id || seen.current.has(row.id)) return;
        seen.current.add(row.id);
        setItems((current) => [row, ...current].slice(0, 20));
        setToast(row);
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setToast(null), 9000);
        // Fetch sender details for the notification panel.
        loadUnread(false);
      })
      .subscribe();
    const poll = window.setInterval(() => loadUnread(true), 15000);
    return () => {
      window.clearInterval(poll);
      if (timer.current) window.clearTimeout(timer.current);
      supabase.removeChannel(channel);
    };
  }, [user?.id, loadUnread]);

  const openMessages = () => {
    setToast(null);
    setOpen(false);
    navigate(messagePath());
  };

  if (!user?.id) return null;
  return <>
    <div className="relative">
      <button onClick={() => setOpen((value) => !value)} aria-label={`Messages, ${items.length} unread`}
        className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100 transition-colors">
        <Bell className="h-5 w-5" />
        {items.length > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-4 h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">{items.length > 9 ? '9+' : items.length}</span>}
      </button>
      {open && <div className="absolute right-0 top-12 z-50 w-[min(92vw,360px)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div><p className="font-bold text-slate-900">Messages</p><p className="text-xs text-slate-500">{items.length} unread</p></div>
          <button onClick={() => setOpen(false)} aria-label="Close notifications" className="p-1 text-slate-500"><X className="h-4 w-4"/></button>
        </div>
        {items.length === 0 ? <p className="p-5 text-sm text-slate-500">You're all caught up.</p> :
          <div className="max-h-80 overflow-y-auto divide-y">{items.map((item) => <button key={item.id} onClick={openMessages} className="block w-full p-4 text-left hover:bg-slate-50">
            <p className="text-sm font-semibold text-slate-900">{item.subject || 'New message'}</p>
            <p className="mt-1 text-xs text-slate-500">{item.sender?.full_name || 'New sender'} · {item.created_at ? new Date(item.created_at).toLocaleString() : 'Just now'}</p>
            <p className="mt-1 line-clamp-2 text-sm text-slate-600">{item.body}</p>
          </button>)}</div>}
        <button onClick={openMessages} className="flex w-full items-center justify-center gap-2 border-t px-4 py-3 text-sm font-semibold text-primary hover:bg-slate-50"><MessageSquare className="h-4 w-4"/> Open messages</button>
      </div>}
    </div>
    {toast && <div role="alert" aria-live="assertive" className="fixed right-4 top-20 z-[100] w-[min(92vw,380px)] rounded-xl border border-blue-200 bg-white p-4 shadow-2xl">
      <div className="flex items-start gap-3">
        <span className="rounded-full bg-blue-50 p-2 text-blue-700"><MessageSquare className="h-5 w-5"/></span>
        <button onClick={openMessages} className="min-w-0 flex-1 text-left">
          <p className="text-xs font-bold uppercase tracking-wide text-blue-700">New message received</p>
          <p className="mt-1 font-semibold text-slate-900">{toast.subject || 'You have a new message'}</p>
          <p className="mt-1 text-sm text-slate-600">{toast.sender?.full_name || 'Open your inbox'}{toast.body ? `: ${toast.body.slice(0, 110)}` : ''}</p>
          <span className="mt-2 inline-block text-xs font-semibold text-primary">Tap to view message →</span>
        </button>
        <button onClick={() => setToast(null)} aria-label="Dismiss notification" className="text-slate-400 hover:text-slate-700"><X className="h-4 w-4"/></button>
      </div>
    </div>}
  </>;
}
