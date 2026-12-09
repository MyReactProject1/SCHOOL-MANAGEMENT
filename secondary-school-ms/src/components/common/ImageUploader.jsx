import React, { useState } from 'react';
import { Upload } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';

export default function ImageUploader({ bucket = 'school-assets', folder = 'branding', currentUrl, onUploaded, label = 'Upload Image' }) {
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const ext = file.name.split('.').pop();
      const filePath = `${folder}/${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from(bucket).upload(filePath, file, { upsert: true });
      if (error) throw error;
      const { data } = supabase.storage.from(bucket).getPublicUrl(filePath);
      onUploaded(data.publicUrl);
    } catch (err) {
      alert(`Upload failed: ${err.message}`);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-slate-700">{label}</label>
      <div className="flex items-center gap-4">
        {currentUrl && (
          <img src={currentUrl} alt={label} className="h-14 w-14 rounded-lg object-contain border bg-slate-50 p-1" />
        )}
        <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50">
          <Upload className="w-4 h-4" />
          <span>{uploading ? 'Uploading...' : 'Choose File'}</span>
          <input type="file" accept="image/*" onChange={handleFileChange} disabled={uploading} className="hidden" />
        </label>
      </div>
    </div>
  );
}
