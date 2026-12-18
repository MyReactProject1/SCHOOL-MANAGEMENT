import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { DEFAULT_SCHOOL_CONFIG } from '../config/schoolConfig';

const SchoolContext = createContext(null);

export function SchoolProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULT_SCHOOL_CONFIG);
  const [branding, setBranding] = useState(DEFAULT_SCHOOL_CONFIG);
  const [loading, setLoading] = useState(true);

  const applyThemeColors = (brand) => {
    if (!brand) return;
    const root = document.documentElement;
    if (brand.primary_color) root.style.setProperty('--color-primary', brand.primary_color);
    if (brand.secondary_color) root.style.setProperty('--color-secondary', brand.secondary_color);
    if (brand.accent_color) root.style.setProperty('--color-accent', brand.accent_color);
  };

  const loadSchoolData = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const brandingTable = session ? 'school_branding' : 'public_school_branding';
      const [{ data: settingsData }, { data: brandingData }] = await Promise.all([
        supabase.from('school_settings').select('*').limit(1).single(),
        supabase.from(brandingTable).select('*').limit(1).single(),
      ]);

      if (settingsData) setSettings((prev) => ({ ...prev, ...settingsData }));
      if (brandingData) {
        setBranding((prev) => ({ ...prev, ...brandingData }));
        applyThemeColors(brandingData);
      } else {
        applyThemeColors(DEFAULT_SCHOOL_CONFIG);
      }
    } catch {
      applyThemeColors(DEFAULT_SCHOOL_CONFIG);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSchoolData();
  }, []);

  return (
    <SchoolContext.Provider value={{ settings, branding, loading, reloadSchool: loadSchoolData }}>
      {children}
    </SchoolContext.Provider>
  );
}

export const useSchool = () => useContext(SchoolContext);
