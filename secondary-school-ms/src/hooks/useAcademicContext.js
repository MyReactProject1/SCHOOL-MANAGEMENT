import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

export function useAcademicContext() {
  const [activeSession, setActiveSession] = useState(null);
  const [activeTerm, setActiveTerm] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchActive = async () => {
    setLoading(true);
    const [{ data: sessionData }, { data: termData }] = await Promise.all([
      supabase.from('academic_sessions').select('*').eq('is_active', true).limit(1).single(),
      supabase.from('academic_terms').select('*').eq('is_active', true).limit(1).single(),
    ]);
    setActiveSession(sessionData || null);
    setActiveTerm(termData || null);
    setLoading(false);
  };

  useEffect(() => {
    fetchActive();
  }, []);

  return { activeSession, activeTerm, loading, refreshAcademic: fetchActive };
}
