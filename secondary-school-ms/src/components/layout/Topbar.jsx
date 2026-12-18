import React from 'react';
import { Menu, LogOut, Calendar } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useAcademicContext } from '../../hooks/useAcademicContext';
import MessageNotifications from './MessageNotifications';

export default function Topbar({ onMenuClick }) {
  const { profile, signOut } = useAuth();
  const { activeSession, activeTerm } = useAcademicContext();

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="hidden sm:flex items-center gap-2 text-xs font-medium bg-slate-100 text-slate-700 px-3 py-1.5 rounded-full">
          <Calendar className="w-3.5 h-3.5 text-primary" />
          <span>
            {activeSession?.name || 'No Active Session'} • {activeTerm?.name || 'No Active Term'}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <MessageNotifications />
        <div className="text-right">
          <p className="text-sm font-semibold text-slate-800">{profile?.full_name}</p>
          <p className="text-xs text-slate-500">{profile?.email}</p>
        </div>
        <button
          onClick={signOut}
          title="Sign Out"
          className="p-2 rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-600 transition-colors"
        >
          <LogOut className="w-5 h-5" />
        </button>
      </div>
    </header>
  );
}
