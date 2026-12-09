import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import LoadingSpinner from '../common/LoadingSpinner';

export default function ProtectedRoute({ children, allowedRoles = [] }) {
  const { session, profile, roles, mustChangePassword, loading } = useAuth();

  if (loading) return <LoadingSpinner fullScreen />;
  if (!session) return <Navigate to="/login" replace />;
  if (profile && !profile.is_active) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="bg-white p-8 rounded-xl shadow border text-center max-w-md">
          <h2 className="text-xl font-bold text-red-600 mb-2">Account Suspended</h2>
          <p className="text-slate-600">Please contact the school administration for assistance.</p>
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
