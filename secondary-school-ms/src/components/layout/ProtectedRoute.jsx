import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../contexts/AuthContext';
import LoadingSpinner from '../common/LoadingSpinner';

export default function ProtectedRoute({ children, allowedRoles = [] }) {
  const { session, profile, roles, mustChangePassword, loading, signOut } = useAuth();
  const location = useLocation();
  const [feeHold, setFeeHold] = useState(false);
  const [feeHoldChecked, setFeeHoldChecked] = useState(false);

  useEffect(() => {
    let active = true;
    const checkHold = async () => {
      if (!session?.user?.id || !roles.includes('student') || !supabase) { setFeeHold(false); setFeeHoldChecked(true); return; }
      const { data: student } = await supabase.from('students').select('id').eq('profile_id', session.user.id).maybeSingle();
      if (!student?.id) { if (active) setFeeHoldChecked(true); return; }
      const { data: holds } = await supabase.from('student_fee_access_locks').select('id').eq('student_id', student.id).eq('is_locked', true).limit(1);
      if (active) { setFeeHold(Boolean(holds?.length)); setFeeHoldChecked(true); }
    };
    setFeeHoldChecked(false); checkHold();
    return () => { active = false; };
  }, [session?.user?.id, roles, location.pathname]);

  if (loading) return <LoadingSpinner fullScreen />;
  if (!session) return <Navigate to="/login" replace />;
  if (profile && (!profile.is_active || (profile.employment_status && profile.employment_status !== 'active'))) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-6">
        <div className="bg-white p-8 rounded-2xl shadow-lg border border-red-200 text-center max-w-md space-y-4">
          <h2 className="text-xl font-bold text-red-600">Account Inactive</h2>
          <p className="text-sm text-slate-600">
            Your portal access has been deactivated by the school administration. Your historical profile remains archived for administrative review.
          </p>
          {(profile.employment_status_reason || profile.suspension_reason) && (
            <p className="text-xs bg-red-50 text-red-700 p-2.5 rounded-lg border border-red-100">
              Reason: {profile.employment_status_reason || profile.suspension_reason}
            </p>
          )}
          <button
            type="button"
            onClick={() => signOut()}
            className="px-5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
          >
            Return to Login
          </button>
        </div>
      </div>
    );
  }
  if (mustChangePassword) return <Navigate to="/change-password" replace />;
  if (roles.includes('student') && !feeHoldChecked) return <LoadingSpinner fullScreen />;
  if (roles.includes('student') && feeHold && !location.pathname.startsWith('/student/fees') && !location.pathname.startsWith('/student/messages')) return <Navigate to="/student/fees" replace state={{ feeHold: true }} />;
  if (allowedRoles.length > 0 && !allowedRoles.some((r) => roles.includes(r))) {
    return <Navigate to="/" replace />;
  }

  return children;
}
