import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed.' }, 405);
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return reply({ error: 'Password recovery is not configured.' }, 500);
  const token = req.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply({ error: 'Authentication required.' }, 401);
  const admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  try {
    const { data: auth, error: authErr } = await admin.auth.getUser(token);
    if (authErr || !auth.user) return reply({ error: 'Invalid session.' }, 401);
    const { data: caller } = await admin.from('profiles').select('role,is_active').eq('id', auth.user.id).maybeSingle();
    if (!caller || caller.role !== 'super_admin' || !caller.is_active) return reply({ error: 'Only an active Super Admin can reset passwords.' }, 403);
    const { user_id } = await req.json();
    if (typeof user_id !== 'string') return reply({ error: 'A valid user ID is required.' }, 400);
    const { data: target } = await admin.from('profiles').select('id,full_name,email,role,staff_id,is_active').eq('id', user_id).maybeSingle();
    if (!target || target.role === 'super_admin' || !target.is_active) return reply({ error: 'The selected account cannot be reset.' }, 404);
    // Staff accounts return to their Staff ID as the temporary password. For other account types, issue a random temporary password.
    const temporaryPassword = target.role === 'staff' && target.staff_id ? target.staff_id : `Tmp!${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}A9`;
    const { data: targetAuth } = await admin.auth.admin.getUserById(user_id);
    const { error: updateErr } = await admin.auth.admin.updateUserById(user_id, { password: temporaryPassword, user_metadata: { ...(targetAuth.user?.user_metadata || {}), must_change_password: true } });
    if (updateErr) return reply({ error: updateErr.message }, 400);
    const { error: profileErr } = await admin.from('profiles').update({ must_change_password: true }).eq('id', user_id);
    if (profileErr) return reply({ error: 'Password reset, but the mandatory-change flag could not be updated. Contact support.' }, 500);
    return reply({ user: { id: target.id, full_name: target.full_name, email: target.email }, temporary_password: temporaryPassword });
  } catch { return reply({ error: 'The password reset could not be completed.' }, 500); }
});
