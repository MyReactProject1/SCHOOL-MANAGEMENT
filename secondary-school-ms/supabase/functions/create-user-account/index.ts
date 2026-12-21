import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const STAFF_ROLES = new Set(['staff']);
const SECONDARY_ROLES = new Set<string>();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: 'The account-provisioning function is not configured.' }, 500);
  }

  const authorization = req.headers.get('Authorization') || '';
  const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) return json({ error: 'Authentication is required.' }, 401);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    // Validate the caller's JWT with Supabase Auth, then read their current
    // database role using the server-only service client.
    const { data: authData, error: authError } = await admin.auth.getUser(accessToken);
    if (authError || !authData.user) return json({ error: 'Your session is invalid or expired.' }, 401);

    const { data: caller, error: callerError } = await admin
      .from('profiles')
      .select('id, role, secondary_roles, is_active, employment_status')
      .eq('id', authData.user.id)
      .maybeSingle();

    if (callerError || !caller || !caller.is_active || (caller.employment_status && caller.employment_status !== 'active')) {
      return json({ error: 'Your account is not authorized to provision users.' }, 403);
    }

    const body = await req.json();
    let email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    let password = typeof body.password === 'string' ? body.password : '';
    const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
    const requestedRole = typeof body.role === 'string' ? body.role : 'staff';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : null;
    let staffId = typeof body.staff_id === 'string' ? body.staff_id.trim() : null;
    const designation = typeof body.designation === 'string' ? body.designation.trim() : null;
    const admissionNumber = typeof body.admission_number === 'string' ? body.admission_number.trim() : null;
    const requestedSecondary = Array.isArray(body.secondary_roles) ? body.secondary_roles : [];

    // Staff receive a generated permanent Staff ID; it is their one-time initial password.
    if (requestedRole === 'staff') {
      staffId = staffId || `STF-${crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase()}`;
      password = staffId;
    }
    if (password.length < 8) return json({ error: 'Password must contain at least 8 characters.' }, 400);
    if (!fullName || fullName.length > 120) return json({ error: 'A full name of 1–120 characters is required.' }, 400);
    if (requestedSecondary.some((role: unknown) => typeof role !== 'string' || !SECONDARY_ROLES.has(role))) {
      return json({ error: 'One or more secondary roles are not permitted.' }, 400);
    }

    const effectiveRoles = [caller.role, ...(Array.isArray(caller.secondary_roles) ? caller.secondary_roles : [])];
    const isPrincipal = caller.role === 'principal';
    const isSuperAdmin = caller.role === 'super_admin';
    const isStudentAdmin = effectiveRoles.includes('student_admin');
    // Recruitment and staff-account creation belong exclusively to the Super Admin.
    const canCreateStaff = isSuperAdmin;
    const canCreateStudent = isPrincipal || isStudentAdmin;

    if (!canCreateStaff && !canCreateStudent) {
      return json({ error: 'Only the Super Admin can employ staff. Principal or Student Admin access is limited to permitted student-account workflows.' }, 403);
    }
    if (requestedRole === 'student' && !canCreateStudent) {
      return json({ error: 'Your account is not permitted to create student accounts.' }, 403);
    }
    if (requestedRole !== 'student' && (!canCreateStaff || !STAFF_ROLES.has(requestedRole))) {
      return json({ error: 'The requested primary role is not permitted.' }, 400);
    }

    // Institutional login identity is generated server-side; callers cannot choose or spoof it.
    const { data: schoolSettings, error: settingsError } = await admin
      .from('school_settings').select('school_name,institutional_domain').limit(1).maybeSingle();
    if (settingsError) return json({ error: 'School email settings could not be read.' }, 500);
    const domain = (schoolSettings?.institutional_domain || '').toLowerCase().trim();
    if (!schoolSettings?.school_name?.trim() || !domain) {
      return json({ error: 'The Super Admin must configure the school name and owned institutional domain before creating user accounts.' }, 400);
    }
    const localName = fullName.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!localName) return json({ error: 'The full name cannot be converted into a login identity.' }, 400);
    const mailboxGroup = requestedRole === 'student' ? 'student' : 'staff';
    const suffix = mailboxGroup === 'staff' ? '01' : '';
    const base = `${localName}${suffix}`;
    const { data: existingIdentities, error: identityError } = await admin.from('profiles').select('email').ilike('email', `%@${mailboxGroup}.${domain}`);
    if (identityError) return json({ error: 'Existing institutional identities could not be checked.' }, 500);
    const used = new Set((existingIdentities || []).map((row: { email: string | null }) => (row.email || '').toLowerCase()));
    let candidate = `${base}@${mailboxGroup}.${domain}`;
    if (used.has(candidate)) {
      let index = mailboxGroup === 'staff' ? 2 : 1;
      do { candidate = `${localName}${String(index).padStart(2, '0')}@${mailboxGroup}.${domain}`; index += 1; } while (used.has(candidate));
    }
    email = candidate;

    const secondaryRoles = [...new Set(requestedSecondary as string[])].filter((role) => role !== requestedRole);
    if (requestedRole === 'student' && secondaryRoles.length > 0) {
      return json({ error: 'Student accounts cannot be assigned staff secondary roles.' }, 400);
    }

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        staff_id: isStudentAdmin ? null : staffId,
        designation: isStudentAdmin ? null : designation,
        must_change_password: true,
      },
    });

    if (createError || !created.user) {
      return json({ error: createError?.message || 'The account could not be created.' }, 400);
    }

    const userId = created.user.id;
    const { error: profileError } = await admin.from('profiles').upsert({
      id: userId,
      full_name: fullName,
      email,
      phone,
      role: requestedRole,
      staff_category: 'unassigned',
      secondary_roles: secondaryRoles,
      staff_id: isStudentAdmin ? null : (staffId || null),
      designation: isStudentAdmin ? null : (designation || null),
      admission_number: requestedRole === 'student' ? (admissionNumber || null) : null,
      is_active: true,
      employment_status: 'active',
      must_change_password: true,
    });

    if (profileError) {
      // Avoid leaving an Auth user without a corresponding application profile.
      await admin.auth.admin.deleteUser(userId);
      return json({ error: 'The user profile could not be provisioned. No account was retained.' }, 500);
    }

    return json({ user: { id: userId, email, staff_id: staffId, temporary_password: requestedRole === 'staff' ? staffId : undefined } }, 201);
  } catch (_error) {
    return json({ error: 'The account-provisioning request could not be completed.' }, 500);
  }
});
