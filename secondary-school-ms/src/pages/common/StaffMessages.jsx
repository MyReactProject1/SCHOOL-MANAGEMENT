import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Inbox, Send, PenSquare, RefreshCw, Mail, MailOpen, Reply, Search, ArrowLeft } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import Badge from '../../components/common/Badge';

const dateLabel = (value) => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

export default function StaffMessages() {
  const { user } = useAuth();
  const [messages, setMessages] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [folder, setFolder] = useState('inbox');
  const [selected, setSelected] = useState(null);
  const [composing, setComposing] = useState(false);
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!supabase || !user?.id) return;
    setLoading(true); setError('');
    const [{ data, error: messageError }, { data: people, error: peopleError }] = await Promise.all([
      supabase.from('staff_messages').select('id,sender_id,recipient_id,reply_to,subject,body,read_at,created_at,sender:profiles!staff_messages_sender_id_fkey(full_name,role),recipient:profiles!staff_messages_recipient_id_fkey(full_name,role)').order('created_at', { ascending: false }).limit(500),
      supabase.rpc('staff_get_management_contacts'),
    ]);
    if (messageError) setError(messageError.message); else setMessages(data || []);
    if (peopleError) setError((current) => current || peopleError.message); else setContacts(people || []);
    setLoading(false);
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!user?.id || !supabase) return undefined;
    const channel = supabase.channel(`mailbox-${user.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'staff_messages', filter: `recipient_id=eq.${user.id}` }, load).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'staff_messages', filter: `sender_id=eq.${user.id}` }, load).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id, load]);

  const inbox = useMemo(() => messages.filter((m) => m.recipient_id === user?.id), [messages, user?.id]);
  const sent = useMemo(() => messages.filter((m) => m.sender_id === user?.id), [messages, user?.id]);
  const unread = inbox.filter((m) => !m.read_at).length;
  const rows = (folder === 'sent' ? sent : inbox).filter((m) => `${m.subject} ${m.body} ${m.sender?.full_name} ${m.recipient?.full_name}`.toLowerCase().includes(search.toLowerCase()));

  const markRead = async (message) => {
    if (message.recipient_id !== user?.id || message.read_at) return;
    const { error: readError } = await supabase.rpc('staff_mark_message_read', { p_message_id: message.id });
    if (readError) setError(readError.message);
    else setMessages((old) => old.map((m) => m.id === message.id ? { ...m, read_at: new Date().toISOString() } : m));
  };
  const openMessage = async (message) => { setSelected(message); setComposing(false); await markRead(message); };
  const newMessage = () => { setSelected(null); setComposing(true); setReplyTo(null); setRecipient(''); setSubject(''); setBody(''); setError(''); setNotice(''); };
  const reply = (message) => {
    const otherId = message.sender_id === user?.id ? message.recipient_id : message.sender_id;
    setRecipient(otherId); setReplyTo(message); setSubject(message.subject.toLowerCase().startsWith('re:') ? message.subject : `Re: ${message.subject}`); setBody(''); setSelected(null); setComposing(true); setError('');
  };
  const sendMessage = async (event) => {
    event.preventDefault(); if (!recipient || !subject.trim() || !body.trim()) return;
    setSending(true); setError(''); setNotice('');
    const { error: sendError } = await supabase.rpc('staff_send_message', { p_recipient_id: recipient, p_subject: subject.trim(), p_body: body.trim(), p_reply_to: replyTo?.id || null });
    if (sendError) setError(sendError.message);
    else { setNotice('Your message has been sent.'); setComposing(false); setFolder('sent'); setReplyTo(null); await load(); }
    setSending(false);
  };

  return <div className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold text-slate-900">Messages</h1><p className="text-sm text-slate-500">Your private school mailbox. Send and receive messages with students, staff and school management.</p></div><div className="flex gap-2"><button onClick={load} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold"><RefreshCw className="h-4 w-4"/>Refresh</button><button onClick={newMessage} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white"><PenSquare className="h-4 w-4"/>Compose</button></div></header>
    {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}{notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
    <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="h-fit rounded-xl border bg-white p-3"><button onClick={() => { setFolder('inbox'); setSelected(null); setComposing(false); }} className={`mb-2 flex w-full items-center justify-between rounded-lg px-3 py-3 text-sm font-semibold ${folder === 'inbox' ? 'bg-blue-50 text-primary' : 'text-slate-700 hover:bg-slate-50'}`}><span className="flex items-center gap-3"><Inbox className="h-4 w-4"/>Inbox</span>{unread > 0 && <Badge variant="warning">{unread}</Badge>}</button><button onClick={() => { setFolder('sent'); setSelected(null); setComposing(false); }} className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm font-semibold ${folder === 'sent' ? 'bg-blue-50 text-primary' : 'text-slate-700 hover:bg-slate-50'}`}><Send className="h-4 w-4"/>Sent</button><div className="mt-4 border-t pt-3"><p className="px-3 text-xs text-slate-400">MAILBOX</p><p className="px-3 pt-2 text-xs text-slate-500">{inbox.length} received · {sent.length} sent</p></div></aside>
      <section className="min-w-0 overflow-hidden rounded-xl border bg-white">
        {composing ? <form onSubmit={sendMessage} className="space-y-4 p-5"><div className="flex items-center gap-2 border-b pb-4"><button type="button" onClick={() => setComposing(false)} className="rounded-lg p-2 hover:bg-slate-100"><ArrowLeft className="h-4 w-4"/></button><h2 className="font-bold">{replyTo ? 'Reply to message' : 'New message'}</h2></div><label className="block text-sm font-semibold text-slate-700">To<select required value={recipient} onChange={(e) => setRecipient(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2.5 font-normal"><option value="">Choose a student, staff member or administrator…</option>{contacts.map((p) => <option key={p.id} value={p.id}>{p.full_name} · {p.role.replaceAll('_',' ')}{p.admission_number ? ` · ${p.admission_number}` : p.staff_id ? ` · ${p.staff_id}` : ''}</option>)}</select></label><label className="block text-sm font-semibold text-slate-700">Subject<input required maxLength={160} value={subject} onChange={(e) => setSubject(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2.5 font-normal" placeholder="Enter message subject"/></label><label className="block text-sm font-semibold text-slate-700">Message<textarea required maxLength={5000} rows={10} value={body} onChange={(e) => setBody(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-3 font-normal" placeholder="Write your message…"/></label><div className="flex justify-end"><button disabled={sending} className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Send className="h-4 w-4"/>{sending ? 'Sending…' : 'Send message'}</button></div></form> : selected ? <div><div className="flex items-center justify-between border-b p-4"><button onClick={() => setSelected(null)} className="flex items-center gap-2 text-sm font-semibold text-slate-600"><ArrowLeft className="h-4 w-4"/>Back to {folder}</button><button onClick={() => reply(selected)} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold"><Reply className="h-4 w-4"/>Reply</button></div><article className="p-5"><h2 className="text-xl font-bold text-slate-900">{selected.subject}</h2><div className="mt-4 border-y py-4 text-sm"><p><span className="text-slate-500">From: </span><b>{selected.sender?.full_name || 'School account'}</b></p><p className="mt-1"><span className="text-slate-500">To: </span>{selected.recipient?.full_name || 'School account'}</p><p className="mt-1 text-xs text-slate-500">{dateLabel(selected.created_at)}</p></div><p className="whitespace-pre-wrap py-6 text-sm leading-7 text-slate-700">{selected.body}</p></article></div> : <><div className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><h2 className="flex items-center gap-2 font-bold text-slate-900">{folder === 'sent' ? <Send className="h-4 w-4"/> : <Inbox className="h-4 w-4"/>}{folder === 'sent' ? 'Sent messages' : 'Inbox'}</h2><div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400"/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search mailbox" className="w-56 rounded-lg border py-2 pl-9 pr-3 text-sm"/></div></div>{loading ? <p className="p-8 text-center text-sm text-slate-500">Loading mailbox…</p> : rows.length === 0 ? <div className="p-12 text-center"><MailOpen className="mx-auto h-8 w-8 text-slate-300"/><p className="mt-3 font-semibold text-slate-700">{search ? 'No matching messages' : 'Your mailbox is empty'}</p><p className="mt-1 text-sm text-slate-500">{folder === 'inbox' ? 'Messages sent to you will appear here.' : 'Messages you send will appear here.'}</p></div> : <div className="divide-y">{rows.map((m) => { const incoming = m.recipient_id === user?.id; const person = incoming ? m.sender?.full_name : m.recipient?.full_name; return <button key={m.id} onClick={() => openMessage(m)} className={`flex w-full items-start gap-3 p-4 text-left hover:bg-slate-50 ${incoming && !m.read_at ? 'bg-blue-50/40' : ''}`}><span className="mt-1 text-slate-400">{incoming && !m.read_at ? <Mail className="h-5 w-5 text-primary"/> : <MailOpen className="h-5 w-5"/>}</span><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center justify-between gap-2"><span className={`text-sm ${incoming && !m.read_at ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'}`}>{person || 'School account'}</span><span className="text-xs text-slate-400">{dateLabel(m.created_at)}</span></span><span className={`mt-1 block text-sm ${incoming && !m.read_at ? 'font-bold text-slate-900' : 'text-slate-700'}`}>{m.subject}</span><span className="mt-1 block truncate text-sm text-slate-500">{m.body}</span></span>{incoming && !m.read_at && <Badge variant="warning">New</Badge>}</button>; })}</div>}</>}
      </section>
    </div>
  </div>;
}
