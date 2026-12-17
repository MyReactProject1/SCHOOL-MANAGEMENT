import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import LoadingSpinner from '../common/LoadingSpinner';

export default function ProtectedRoute({ children, allowedRoles = [] }) {
  const { session, profile, roles, mustChangePassword, loading, signOut } = useAuth();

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
  if (allowedRoles.length > 0 && !allowedRoles.some((r) => roles.includes(r))) {
    return <Navigate to="/" replace />;
  }

  return children;
}
