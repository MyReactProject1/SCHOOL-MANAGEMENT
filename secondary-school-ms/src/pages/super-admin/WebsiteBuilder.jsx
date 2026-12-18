import React, { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, Save, Globe, Plus, Trash2, ChevronUp, ChevronDown, Monitor, Smartphone, Tablet, RotateCcw } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import { useSchool } from '../../contexts/SchoolContext';

const starterSections = [
  { id: 'hero', type: 'hero', visible: true, eyebrow: 'WELCOME TO OUR SCHOOL', heading: 'A place to learn, grow and succeed', body: 'We are committed to providing quality education and building confident future leaders.', buttonText: 'Portal Login' },
  { id: 'about', type: 'text', visible: true, heading: 'About Our School', body: 'We nurture curiosity, character and academic excellence in every learner.' },
  { id: 'features', type: 'features', visible: true, heading: 'Why Choose Us', items: [{ title: 'Academic Excellence', body: 'Strong teaching and a supportive learning environment.' }, { title: 'A Safe Community', body: 'A welcoming environment where every learner matters.' }, { title: 'Parent Partnership', body: 'Working together for every student’s success.' }] },
];

export default function WebsiteBuilder() {
  const { profile } = useAuth();
  const { settings, reloadSchool } = useSchool();
  const [schoolName, setSchoolName] = useState(settings?.school_name || '');
  const [savingSchoolName, setSavingSchoolName] = useState(false);
  const [page, setPage] = useState(null);
  const [sections, setSections] = useState(starterSections);
  const [theme, setTheme] = useState({ primary: '#1d4ed8', secondary: '#0f172a', font: 'Inter' });
  const [savedSections, setSavedSections] = useState(starterSections);
  const [savedTheme, setSavedTheme] = useState(theme);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [device, setDevice] = useState('desktop');
  const [previewPublished, setPreviewPublished] = useState(false);
  const dirty = JSON.stringify(sections) !== JSON.stringify(savedSections) || JSON.stringify(theme) !== JSON.stringify(savedTheme);

  useEffect(() => { setSchoolName(settings?.school_name || ''); }, [settings?.school_name]);

  const saveSchoolName = async () => {
    const nextName = schoolName.trim();
    if (!supabase || !profile?.id || !settings?.id || !nextName) {
      setMessage('Enter a school name and make sure the school settings record is available.');
      return;
    }
    if (profile.role !== 'super_admin') {
      setMessage('Only the Super Admin can change the school name.');
      return;
    }
    if (!window.confirm('Change the official school name to "' + nextName + '"?')) return;
    setSavingSchoolName(true); setMessage('');
    const { error } = await supabase.from('school_settings').update({ school_name: nextName, updated_at: new Date().toISOString() }).eq('id', settings.id);
    if (error) setMessage('School name could not be saved: ' + error.message);
    else { await reloadSchool(); setMessage('School name updated successfully across the system.'); }
    setSavingSchoolName(false);
  };


  useEffect(() => {
    let active = true;
    (async () => {
      if (!supabase) { setBusy(false); setMessage('Connect Supabase to manage your website.'); return; }
      const [{ data: pageData, error: pageError }, { data: settingsData }] = await Promise.all([
        supabase.from('website_pages').select('*').eq('slug', 'home').maybeSingle(),
        supabase.from('website_settings').select('*').eq('id', 1).maybeSingle(),
      ]);
      if (!active) return;
      if (pageError) setMessage(pageError.message);
      if (pageData) {
        setPage(pageData);
        const nextSections = pageData.draft_content?.sections || starterSections;
        setSections(nextSections); setSavedSections(nextSections);
      }
      if (settingsData?.draft_theme) { setTheme(settingsData.draft_theme); setSavedTheme(settingsData.draft_theme); }
      setBusy(false);
    })();
    return () => { active = false; };
  }, []);

  const updateSection = (id, patch) => setSections((current) => current.map((s) => s.id === id ? { ...s, ...patch } : s));
  const moveSection = (index, direction) => setSections((current) => {
    const next = [...current]; const target = index + direction;
    if (target < 0 || target >= next.length) return current;
    [next[index], next[target]] = [next[target], next[index]]; return next;
  });
  const addSection = (type) => {
    const id = `${type}-${Date.now()}`;
    const section = type === 'hero'
      ? { id, type, visible: true, eyebrow: 'WELCOME', heading: 'Your school, your future', body: 'Add a short introduction about your school.', buttonText: 'Portal Login' }
      : type === 'features'
        ? { id, type, visible: true, heading: 'Our Highlights', items: [{ title: 'New feature', body: 'Describe this feature.' }] }
        : { id, type: 'text', visible: true, heading: 'New Section', body: 'Write your content here.' };
    setSections((current) => [...current, section]);
  };

  const save = async (publish = false) => {
    if (!supabase || !profile?.id) return;
    setSaving(true); setMessage('');
    const content = { sections };
    const payload = { draft_content: content, updated_at: new Date().toISOString(), updated_by: profile.id };
    if (publish) Object.assign(payload, { published_content: content, is_published: true, published_at: new Date().toISOString(), published_by: profile.id });
    const { data, error } = await supabase.from('website_pages').upsert({ ...(page?.id ? { id: page.id } : {}), slug: 'home', title: 'Home', is_home: true, ...payload }, { onConflict: 'slug' }).select().single();
    if (error) { setMessage(error.message); setSaving(false); return; }
    const { error: themeError } = await supabase.from('website_settings').upsert({ id: 1, draft_theme: theme, updated_at: new Date().toISOString(), updated_by: profile.id, ...(publish ? { published_theme: theme } : {}) });
    if (themeError) setMessage(`Page saved, but theme update failed: ${themeError.message}`);
    else setMessage(publish ? 'Website published successfully.' : 'Draft saved. The live website has not changed.');
    setPage(data); setSavedSections(sections); setSavedTheme(theme); setSaving(false);
  };

  const restoreDraft = () => {
    if (!page?.published_content?.sections) return;
    setSections(page.published_content.sections); setTheme(page.published_theme || savedTheme);
    setMessage('Editor reset to the currently published version. Save as draft or publish to keep changes.');
  };
  const shownSections = useMemo(() => (previewPublished ? (page?.published_content?.sections || savedSections) : sections).filter((s) => s.visible !== false), [previewPublished, page, savedSections, sections]);

  if (busy) return <div className="p-8 text-slate-500">Loading website editor…</div>;
  return <div className="space-y-5">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div><p className="text-sm text-blue-700 font-semibold">PUBLIC WEBSITE</p><h1 className="text-2xl font-bold text-slate-900">Website Builder</h1><p className="text-sm text-slate-500 mt-1">Edit the public home page. Only the School Super Admin can publish changes.</p></div>
      <div className="flex flex-wrap gap-2"><button onClick={restoreDraft} className="px-3 py-2 rounded-lg border text-sm flex items-center gap-2"><RotateCcw size={16}/> Reset to published</button><button disabled={!dirty || saving} onClick={() => save(false)} className="px-4 py-2 rounded-lg bg-slate-800 text-white text-sm flex items-center gap-2 disabled:opacity-40"><Save size={16}/> Save draft</button><button disabled={saving} onClick={() => save(true)} className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm flex items-center gap-2 disabled:opacity-50"><Globe size={16}/> Publish</button></div>
    </div>
    {message && <div className="p-3 rounded-lg bg-blue-50 border border-blue-100 text-sm text-blue-800">{message}</div>}
    <section className="bg-white rounded-xl border p-4 sm:p-5 space-y-3">
      <div><h2 className="font-bold text-slate-900">School Identity</h2><p className="text-sm text-slate-500 mt-1">Change the official school name shown across dashboards, login pages, reports and receipts. This does not change the institutional email domain.</p></div>
      <div className="flex flex-col sm:flex-row gap-2"><input aria-label="School name" value={schoolName} onChange={(e) => setSchoolName(e.target.value)} maxLength={160} placeholder="Enter official school name" className="flex-1 border rounded-lg px-3 py-2 text-sm"/><button type="button" onClick={saveSchoolName} disabled={savingSchoolName || !schoolName.trim() || schoolName.trim() === (settings?.school_name || '')} className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold disabled:opacity-50">{savingSchoolName ? 'Saving…' : 'Save School Name'}</button></div>
      <p className="text-xs text-slate-500">Current name: {settings?.school_name || 'Not set'}. Only the Super Admin can change this setting.</p>
    </section>
    <div className="grid grid-cols-1 xl:grid-cols-[340px_minmax(0,1fr)] gap-5 items-start">
      <div className="space-y-4">
        <section className="bg-white rounded-xl border p-4 space-y-3"><h2 className="font-bold">Page sections</h2><p className="text-xs text-slate-500">Reorder, hide, remove or edit each section. Changes remain drafts until published.</p>
          {sections.map((section, index) => <div key={section.id} className="border rounded-lg p-3 space-y-2">
            <div className="flex items-center justify-between gap-2"><span className="font-semibold text-sm capitalize">{section.type} section</span><div className="flex gap-1"><button title="Move up" onClick={() => moveSection(index, -1)} className="p-1.5 rounded hover:bg-slate-100"><ChevronUp size={16}/></button><button title="Move down" onClick={() => moveSection(index, 1)} className="p-1.5 rounded hover:bg-slate-100"><ChevronDown size={16}/></button><button title={section.visible === false ? 'Show' : 'Hide'} onClick={() => updateSection(section.id, { visible: section.visible === false })} className="p-1.5 rounded hover:bg-slate-100">{section.visible === false ? <EyeOff size={16}/> : <Eye size={16}/>}</button><button title="Delete" onClick={() => setSections((s) => s.filter((x) => x.id !== section.id))} className="p-1.5 rounded text-red-600 hover:bg-red-50"><Trash2 size={16}/></button></div></div>
            <label className="block text-xs text-slate-500">Heading<input value={section.heading || ''} onChange={(e) => updateSection(section.id, { heading: e.target.value })} className="mt-1 w-full border rounded-md px-2.5 py-2 text-sm text-slate-900"/></label>
            {section.type === 'hero' && <label className="block text-xs text-slate-500">Eyebrow<input value={section.eyebrow || ''} onChange={(e) => updateSection(section.id, { eyebrow: e.target.value })} className="mt-1 w-full border rounded-md px-2.5 py-2 text-sm text-slate-900"/></label>}
            <label className="block text-xs text-slate-500">Text<textarea rows={3} value={section.body || ''} onChange={(e) => updateSection(section.id, { body: e.target.value })} className="mt-1 w-full border rounded-md px-2.5 py-2 text-sm text-slate-900"/></label>
            {section.type === 'hero' && <label className="block text-xs text-slate-500">Button label<input value={section.buttonText || ''} onChange={(e) => updateSection(section.id, { buttonText: e.target.value })} className="mt-1 w-full border rounded-md px-2.5 py-2 text-sm text-slate-900"/></label>}
            {section.type === 'features' && <div className="space-y-2">{(section.items || []).map((item, i) => <div key={i} className="bg-slate-50 rounded p-2"><input aria-label="Feature title" value={item.title} onChange={(e) => updateSection(section.id, { items: section.items.map((v, n) => n === i ? { ...v, title: e.target.value } : v) })} className="w-full border rounded px-2 py-1 text-sm mb-1"/><textarea aria-label="Feature description" value={item.body} onChange={(e) => updateSection(section.id, { items: section.items.map((v, n) => n === i ? { ...v, body: e.target.value } : v) })} className="w-full border rounded px-2 py-1 text-xs" rows={2}/></div>)}<button onClick={() => updateSection(section.id, { items: [...(section.items || []), { title: 'New feature', body: 'Describe this feature.' }] })} className="text-xs text-blue-700 font-semibold">+ Add feature</button></div>}
          </div>)}
          <div className="flex flex-wrap gap-2"><button onClick={() => addSection('text')} className="text-xs border rounded-lg px-3 py-2 flex items-center gap-1"><Plus size={14}/> Text section</button><button onClick={() => addSection('features')} className="text-xs border rounded-lg px-3 py-2 flex items-center gap-1"><Plus size={14}/> Features</button><button onClick={() => addSection('hero')} className="text-xs border rounded-lg px-3 py-2 flex items-center gap-1"><Plus size={14}/> Hero</button></div>
        </section>
        <section className="bg-white rounded-xl border p-4 space-y-3"><h2 className="font-bold">Global theme</h2><label className="flex items-center justify-between text-sm">Primary colour<input type="color" value={theme.primary || '#1d4ed8'} onChange={(e) => setTheme({ ...theme, primary: e.target.value })}/></label><label className="flex items-center justify-between text-sm">Footer colour<input type="color" value={theme.secondary || '#0f172a'} onChange={(e) => setTheme({ ...theme, secondary: e.target.value })}/></label><label className="block text-sm">Font<select value={theme.font || 'Inter'} onChange={(e) => setTheme({ ...theme, font: e.target.value })} className="mt-1 w-full border rounded-lg p-2"><option>Inter</option><option>Arial</option><option>Georgia</option><option>Trebuchet MS</option></select></label></section>
      </div>
      <section className="bg-white rounded-xl border overflow-hidden">
        <div className="p-3 border-b flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><span className="text-sm font-semibold">Live preview</span><span className={`text-xs px-2 py-1 rounded-full ${previewPublished ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>{previewPublished ? 'Published version' : 'Draft preview'}</span></div><div className="flex gap-1"><button onClick={() => setDevice('desktop')} className={`p-2 rounded ${device === 'desktop' ? 'bg-slate-100' : ''}`} title="Desktop"><Monitor size={17}/></button><button onClick={() => setDevice('tablet')} className={`p-2 rounded ${device === 'tablet' ? 'bg-slate-100' : ''}`} title="Tablet"><Tablet size={17}/></button><button onClick={() => setDevice('mobile')} className={`p-2 rounded ${device === 'mobile' ? 'bg-slate-100' : ''}`} title="Mobile"><Smartphone size={17}/></button></div><button onClick={() => setPreviewPublished(!previewPublished)} className="text-xs text-blue-700 font-semibold">{previewPublished ? 'Preview draft' : 'Preview published'}</button></div>
        <div className="p-3 bg-slate-100"><div className={`mx-auto bg-white shadow-sm min-h-[620px] transition-all ${device === 'mobile' ? 'max-w-[375px]' : device === 'tablet' ? 'max-w-[760px]' : 'max-w-full'}`} style={{ fontFamily: theme.font || 'Inter' }}>
          <header className="px-6 py-5 border-b flex items-center justify-between"><div className="font-bold text-slate-900">{settings?.school_name || 'Your School'}</div><span className="text-xs px-3 py-2 rounded text-white" style={{ background: theme.primary }}>Portal Login</span></header>
          {shownSections.map((s) => s.type === 'hero' ? <div key={s.id} className="px-6 py-20 text-center" style={{ background: `linear-gradient(135deg, ${theme.primary}18, white)` }}><p className="text-xs font-bold tracking-widest mb-4" style={{ color: theme.primary }}>{s.eyebrow}</p><h2 className="text-3xl md:text-5xl font-extrabold text-slate-900 max-w-3xl mx-auto">{s.heading}</h2><p className="mt-5 text-slate-600 max-w-2xl mx-auto">{s.body}</p><span className="inline-block mt-7 px-5 py-3 rounded-lg text-white text-sm font-semibold" style={{ background: theme.primary }}>{s.buttonText || 'Learn More'}</span></div> : s.type === 'features' ? <div key={s.id} className="px-6 py-12"><h3 className="text-2xl font-bold text-center mb-7">{s.heading}</h3><div className="grid grid-cols-1 md:grid-cols-3 gap-4">{(s.items || []).map((item, i) => <div key={i} className="border rounded-xl p-5"><div className="w-9 h-1 rounded mb-4" style={{ background: theme.primary }}/><h4 className="font-bold">{item.title}</h4><p className="text-sm text-slate-600 mt-2">{item.body}</p></div>)}</div></div> : <div key={s.id} className="px-6 py-12 max-w-4xl mx-auto"><h3 className="text-2xl font-bold">{s.heading}</h3><p className="text-slate-600 mt-3 leading-7">{s.body}</p></div>)}
          <footer className="p-7 text-center text-white text-sm" style={{ background: theme.secondary }}>© {new Date().getFullYear()} {settings?.school_name || 'Your School'}. All rights reserved.</footer>
        </div></div>
      </section>
    </div>
  </div>;
}
