import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabaseClient';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [formMasterClasses, setFormMasterClasses] = useState([]);
  const [teachingAssignments, setTeachingAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const profileRequestRef = useRef(0);

  const loadUserContext = useCallback(async (userId) => {
    const requestId = ++profileRequestRef.current;
    if (!userId || !supabase) {
      setProfile(null);
      setFormMasterClasses([]);
      setTeachingAssignments([]);
      return null;
    }

    const { data: prof, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (requestId !== profileRequestRef.current) return null;

    if (error || !prof) {
      setProfile(null);
      setFormMasterClasses([]);
      setTeachingAssignments([]);
      return null;
    }

    // Load teacher / form master assignments if staff
    if (prof.role !== 'student' && prof.role !== 'super_admin') {
      const [{ data: fm }, { data: tsa }] = await Promise.all([
        supabase
          .from('form_master_assignments')
          .select('*, classes(id, name, category), academic_sessions(id, name, is_active)')
          .eq('teacher_id', userId)
          .eq('academic_sessions.is_active', true),
        supabase
          .from('teacher_subject_assignments')
          .select('*, classes(id, name, category), subjects(id, name, code), academic_sessions(id, name, is_active)')
          .eq('teacher_id', userId)
          .eq('academic_sessions.is_active', true),
      ]);
      if (requestId !== profileRequestRef.current) return null;
      setProfile(prof);
      setFormMasterClasses(fm || []);
      setTeachingAssignments(tsa || []);
    } else {
      if (requestId !== profileRequestRef.current) return null;
      setProfile(prof);
      setFormMasterClasses([]);
      setTeachingAssignments([]);
    }

    return prof;
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return undefined;
    }

    let mounted = true;
    let sessionVersion = 0;
    let authEventReceived = false;

    const syncSession = async (nextSession) => {
      const version = ++sessionVersion;
      setSession(nextSession);
      if (!nextSession?.user?.id) {
        profileRequestRef.current += 1;
        setProfile(null);
        setFormMasterClasses([]);
        setTeachingAssignments([]);
        if (mounted && version === sessionVersion) setLoading(false);
        return;
      }

      setLoading(true);
      await loadUserContext(nextSession.user.id);
      if (mounted && version === sessionVersion) setLoading(false);
    };

    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      if (mounted && !authEventReceived) void syncSession(currentSession);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      authEventReceived = true;
      // Keep this callback synchronous. Supabase recommends running follow-up
      // Auth/Database requests after the callback has returned.
      void Promise.resolve().then(() => {
        if (mounted) return syncSession(nextSession);
        return undefined;
      });
    });

    return () => {
      mounted = false;
      sessionVersion += 1;
      profileRequestRef.current += 1;
      subscription.unsubscribe();
    };
  }, [loadUserContext]);

  // Re-check the authoritative profile periodically so a suspended account
  // cannot continue using an old browser session indefinitely.
  useEffect(() => {
    if (!session?.user?.id || !supabase) return undefined;
    let cancelled = false;
    const checkStatus = async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('is_active,employment_status,role,staff_category,secondary_roles')
        .eq('id', session.user.id)
        .maybeSingle();
      if (cancelled || error) return;
      if (!data || !data.is_active || (data.employment_status && data.employment_status !== 'active')) {
        await supabase.auth.signOut();
        setSession(null); setProfile(null);
        setFormMasterClasses([]); setTeachingAssignments([]);
        return;
      }
      // Refresh the complete authorization context, including class/subject and
      // form-master assignments. Assignment changes take effect without a new login.
      // This also removes dashboards promptly when an assignment is withdrawn.
      await loadUserContext(session.user.id);
    };
    const timer = window.setInterval(checkStatus, 30000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [session?.user?.id, loadUserContext]);

  const signIn = async (email, password) => {
    if (!supabase) throw new Error('Supabase client is not initialized.');
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;
    if (data?.user?.id) {
      const { data: prof, error: profileError } = await supabase
        .from('profiles')
        .select('id, is_active, employment_status, employment_status_reason')
        .eq('id', data.user.id)
        .maybeSingle();

      if (profileError || !prof) {
        await supabase.auth.signOut();
        throw new Error('User profile could not be verified. Please contact the School Super Admin.');
      }
      if (!prof.is_active || (prof.employment_status && prof.employment_status !== 'active')) {
        await supabase.auth.signOut();
        throw new Error(
          prof.employment_status_reason
            ? `Account access is ${prof.employment_status.replaceAll('_', ' ')}: ${prof.employment_status_reason}`
            : 'Your account is not active. Please contact the School Super Admin.'
        );
      }
    }
    return data;
  };

  const signOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setProfile(null);
    setFormMasterClasses([]);
    setTeachingAssignments([]);
  };

  const refreshProfile = async () => {
    if (session?.user?.id) {
      await loadUserContext(session.user.id);
    }
  };

  const completeFirstLoginPasswordChange = async (newPassword) => {
    if (!supabase || !session?.user?.id) {
      throw new Error('No active session.');
    }
    const { error: authErr } = await supabase.auth.updateUser({ password: newPassword });
    if (authErr) throw authErr;

    // The database clears must_change_password only after auth.users confirms
    // that encrypted_password changed; browser clients cannot edit this flag.
    await refreshProfile();
  };

  // Compute all effective roles for multi-role support
  const roles = React.useMemo(() => {
    if (!profile) return [];
    const set = new Set([profile.role, ...(profile.secondary_roles || [])]);
    if (formMasterClasses.length > 0 || teachingAssignments.length > 0) {
      set.add('teacher');
    }
    return Array.from(set).filter(Boolean);
  }, [profile, formMasterClasses, teachingAssignments]);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user || null,
        profile,
        role: profile?.role || null,
        roles,
        formMasterClasses,
        teachingAssignments,
        mustChangePassword: Boolean(profile?.must_change_password),
        loading,
        signIn,
        signOut,
        refreshProfile,
        completeFirstLoginPasswordChange,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
