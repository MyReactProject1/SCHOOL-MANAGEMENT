import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Mail, MessageSquare, RefreshCw, Send } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import Badge from '../../components/common/Badge';

export default function StaffMessages() {
  const { user, roles } = useAuth();
  const isManagement = roles.some((role) => ['principal', 'finance_admin', 'super_admin'].includes(role));
  const [messages, setMessages] = useState([]);
  const [staff, setStaff] = useState([]);
  const [managementContacts, setManagementContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!supabase || !user?.id) return;
    setLoading(true); setError('');
    const [{ data: messageRows, error: messageError }, staffResult] = await Promise.all([
      supabase.from('staff_messages').select('id,sender_id,recipient_id,reply_to,subject,body,read_at,created_at,sender:profiles!staff_messages_sender_id_fkey(full_name,staff_id,role),recipient:profiles!staff_messages_recipient_id_fkey(full_name,staff_id,role)').order('created_at', { ascending: false }).limit(200),
      isManagement ? supabase.from('profiles').select('id,full_name,staff_id,staff_category,role').neq('role','student').neq('role','super_admin').order('full_name') : supabase.rpc('staff_get_management_contacts'),
    ]);
    if (messageError) setError(messageError.message); else setMessages(messageRows || []);
    if (isManagement) setStaff(staffResult.data || []);
    else setManagementContacts(staffResult.data || []);
    setLoading(false);
  }, [user?.id, isManagement]);

  useEffect(() => { load(); }, [load]);

  const unread = useMemo(() => messages.filter((m) => m.recipient_id === user?.id && !m.read_at).length, [messages, user?.id]);

  const startReply = (message) => {
    const otherId = message.sender_id === user?.id ? message.recipient_id : message.sender_id;
    setRecipient(otherId);
    setReplyTo(message);
    setSubject(message.subject.startsWith('Re:') ? message.subject : `Re: ${message.subject}`);
    setBody('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const markRead = async (message) => {
    if (message.recipient_id !== user?.id || message.read_at) return;
    const { error: readError } = await supabase.rpc('staff_mark_message_read', { p_message_id: message.id });
    if (!readError) setMessages((rows) => rows.map((row) => row.id === message.id ? { ...row, read_at: new Date().toISOString() } : row));
  };

  const send = async (event) => {
    event.preventDefault();
    if (!recipient || !subject.trim() || !body.trim()) return;
    setSending(true); setError(''); setNotice('');
    const { error: sendError } = await supabase.rpc('staff_send_message', {
      p_recipient_id: recipient, p_subject: subject.trim(), p_body: body.trim(), p_reply_to: replyTo?.id || null,
    });
    if (sendError) setError(sendError.message);
    else {
      setNotice('Message sent inside the school portal.');
      setSubject(''); setBody(''); setRecipient(''); setReplyTo(null);
      await load();
    }
    setSending(false);
  };

  const grouped = useMemo(() => messages.filter((message) => message.sender_id === user?.id || message.recipient_id === user?.id || isManagement), [messages, user?.id, isManagement]);

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold text-slate-900">Staff Communication</h1><p className="text-sm text-slate-500">Private messages between employees and school management. Messages stay inside this app; no paid email or SMS service is used.</p></div><button onClick={load} className="inline-flex items-center gap-2 px-3 py-2 border rounded-lg text-sm font-semibold"><RefreshCw className="w-4 h-4"/>Refresh</button></div>
    {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
    {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
    <form onSubmit={send} className="bg-white border rounded-xl p-5 space-y-3"><h2 className="font-bold text-slate-900 flex items-center gap-2"><Send className="w-4 h-4 text-primary"/>{replyTo ? 'Reply to message' : isManagement ? 'Send a message to an employee' : 'Send a message to management'}</h2>{isManagement && !replyTo && <label className="block text-xs font-semibold text-slate-600">Employee<select required value={recipient} onChange={(e) => setRecipient(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm"><option value="">Choose employee…</option>{staff.filter((member) => member.id !== user?.id).map((member) => <option key={member.id} value={member.id}>{member.full_name} · {member.staff_id || member.staff_category || member.role}</option>)}</select></label>}{!isManagement && !replyTo && <label className="block text-xs font-semibold text-slate-600">Send to<select required value={recipient} onChange={(e) => setRecipient(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm"><option value="">Choose management contact…</option>{managementContacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.full_name} · {contact.role.replaceAll('_',' ')}</option>)}</select></label>}<label className="block text-xs font-semibold text-slate-600">Subject<input required maxLength={160} value={subject} onChange={(e) => setSubject(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm"/></label><label className="block text-xs font-semibold text-slate-600">Message<textarea required maxLength={5000} rows={4} value={body} onChange={(e) => setBody(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" placeholder="Write a message for this employee…"/></label><div className="flex justify-end gap-2">{(replyTo || !isManagement) && <button type="button" onClick={() => { setReplyTo(null); setRecipient(''); setSubject(''); setBody(''); }} className="px-4 py-2 border rounded-lg text-sm">Clear</button>}<button disabled={sending} className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg text-sm font-semibold"><Send className="w-4 h-4"/>{sending ? 'Sending…' : 'Send message'}</button></div></form>
    {!isManagement && <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-800"><Mail className="w-4 h-4 inline mr-2"/>You have {unread} unread message(s). Reply to management directly from a message below.</div>}
    <section className="bg-white border rounded-xl overflow-hidden"><div className="p-4 border-b flex items-center justify-between"><h2 className="font-bold text-slate-900 flex items-center gap-2"><MessageSquare className="w-4 h-4"/>Message history</h2><Badge variant={unread ? 'warning' : 'neutral'}>{unread} unread</Badge></div>{loading ? <p className="p-6 text-sm text-slate-500">Loading messages…</p> : grouped.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">No messages yet.</p> : <div className="divide-y">{grouped.map((message) => { const incoming = message.recipient_id === user?.id; return <article key={message.id} className="p-4 space-y-2"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold text-slate-900">{message.subject}</p><p className="text-xs text-slate-500">{message.sender?.full_name || 'School management'} → {message.recipient?.full_name || 'Employee'} · {new Date(message.created_at).toLocaleString()}</p></div><div className="flex items-center gap-2">{incoming && !message.read_at && <Badge variant="warning">Unread</Badge>}{incoming && message.read_at && <Badge variant="success">Read</Badge>}{!incoming && message.read_at && <Badge variant="success">Read by recipient</Badge>}{!incoming && !message.read_at && <Badge variant="neutral">Sent</Badge>}</div></div><p className="text-sm text-slate-700 whitespace-pre-wrap">{message.body}</p><div className="flex flex-wrap gap-2">{incoming && !message.read_at && <button onClick={() => markRead(message)} className="px-3 py-1.5 border rounded-lg text-xs font-semibold">Mark as read</button>}{(isManagement || incoming) && <button onClick={() => startReply(message)} className="px-3 py-1.5 border border-primary text-primary rounded-lg text-xs font-semibold">Reply</button>}</div></article>; })}</div>}</section>
  </div>;
}
