import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { GraduationCap, ShieldCheck, BookOpen, CreditCard, ArrowRight } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';

export default function LandingPage() {
  const [published, setPublished] = useState(null);
  const [theme, setTheme] = useState({ primary: '#1d4ed8', secondary: '#0f172a', font: 'Inter' });

  useEffect(() => {
    if (!supabase) return;
    Promise.all([
      supabase.from('published_website_pages').select('title,published_content').eq('slug', 'home').maybeSingle(),
      supabase.from('published_website_theme').select('published_theme').maybeSingle(),
    ]).then(([pageResult, themeResult]) => {
      if (pageResult.data) setPublished(pageResult.data);
      if (themeResult.data?.published_theme) setTheme(themeResult.data.published_theme);
    });
  }, []);

  const sections = published?.published_content?.sections || null;
  return (
    <div className="min-h-screen flex flex-col bg-white" style={{ fontFamily: theme.font || 'Inter' }}>
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <GraduationCap className="h-9 w-9" style={{ color: theme.primary }} />
            <div><h1 className="font-bold text-slate-900 text-base sm:text-lg leading-tight">School Learning Portal</h1><p className="text-xs text-slate-500 hidden sm:block">Learning, records and school services</p></div>
          </div>
          <Link to="/login" className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-medium hover:opacity-90" style={{ background: theme.primary }}><span>Portal Login</span><ArrowRight className="w-4 h-4" /></Link>
        </div>
      </header>
      <main className="flex-1">
        {sections ? sections.filter((s) => s.visible !== false).map((section) => section.type === 'hero' ? (
          <section key={section.id} className="py-20 sm:py-28 px-4 text-center" style={{ background: `linear-gradient(135deg, ${theme.primary}18, #ffffff)` }}>
            <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold mb-4" style={{ color: theme.primary, background: `${theme.primary}15` }}>{section.eyebrow}</span>
            <h2 className="text-3xl sm:text-5xl font-extrabold text-slate-900 tracking-tight max-w-4xl mx-auto">{section.heading}</h2>
            <p className="mt-5 text-lg text-slate-600 max-w-2xl mx-auto">{section.body}</p>
            <Link to="/login" className="inline-block mt-8 px-6 py-3 rounded-lg text-white font-semibold shadow-sm" style={{ background: theme.primary }}>{section.buttonText || 'Portal Login'}</Link>
          </section>
        ) : section.type === 'features' ? (
          <section key={section.id} className="max-w-6xl mx-auto px-4 py-14"><h3 className="text-2xl font-bold text-center text-slate-900 mb-8">{section.heading}</h3><div className="grid grid-cols-1 md:grid-cols-3 gap-6">{(section.items || []).map((item, i) => <div key={i} className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm"><div className="w-9 h-1 rounded mb-4" style={{ background: theme.primary }}/><h4 className="font-bold text-slate-900">{item.title}</h4><p className="text-sm text-slate-600 mt-2">{item.body}</p></div>)}</div></section>
        ) : <section key={section.id} className="max-w-4xl mx-auto px-4 py-14"><h3 className="text-2xl font-bold text-slate-900">{section.heading}</h3><p className="mt-4 text-slate-600 leading-7 whitespace-pre-line">{section.body}</p></section>) : (
          <><section className="py-16 sm:py-24 px-4 text-center max-w-4xl mx-auto"><span className="inline-block px-3 py-1 rounded-full text-xs font-semibold mb-4" style={{ color: theme.primary, background: `${theme.primary}15` }}>Official School Management Portal</span><h2 className="text-3xl sm:text-5xl font-extrabold text-slate-900 tracking-tight">A Connected Digital School</h2><p className="mt-4 text-lg text-slate-600 max-w-2xl mx-auto">Manage academic records, learning resources, assignments, timetables, communication and school operations in one unified platform.</p><Link to="/login" className="inline-block mt-8 px-6 py-3 rounded-lg text-white font-semibold" style={{ background: theme.primary }}>Sign In to Portal</Link></section><section className="max-w-6xl mx-auto px-4 pb-20 grid grid-cols-1 md:grid-cols-3 gap-6"><div className="bg-white p-6 rounded-xl border"><BookOpen className="w-8 h-8 mb-3" style={{ color: theme.primary }}/><h3 className="font-bold">Academic & Results</h3><p className="text-sm text-slate-600 mt-1">Automated CA and examination computation with downloadable report cards.</p></div><div className="bg-white p-6 rounded-xl border"><CreditCard className="w-8 h-8 mb-3" style={{ color: theme.primary }}/><h3 className="font-bold">Fees & Digital Receipts</h3><p className="text-sm text-slate-600 mt-1">Fee invoicing, payment tracking, and official receipts.</p></div><div className="bg-white p-6 rounded-xl border"><ShieldCheck className="w-8 h-8 mb-3" style={{ color: theme.primary }}/><h3 className="font-bold">Role-Based Portals</h3><p className="text-sm text-slate-600 mt-1">Dedicated dashboards for school staff and students.</p></div></section></>
        )}
      </main>
      <footer className="text-slate-300 py-8 px-4 text-center text-sm" style={{ background: theme.secondary }}><p className="font-semibold text-white">School Learning Portal</p><p className="text-xs mt-1">A unified environment for school administration and learning.</p></footer>
    </div>
  );
}
