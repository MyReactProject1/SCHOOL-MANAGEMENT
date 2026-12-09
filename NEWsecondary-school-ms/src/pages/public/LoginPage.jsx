import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Lock, Mail, ArrowLeft, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useSchool } from '../../contexts/SchoolContext';
import { supabase } from '../../lib/supabaseClient';

const ROLE_HOME = {
  principal: '/principal',
  teacher: '/teacher',
  student_admin: '/student-admin',
  finance_admin: '/finance',
  student: '/student',
};

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // First-time Principal bootstrap state (only shown if zero profiles exist in DB)
  const [canBootstrapPrincipal, setCanBootstrapPrincipal] = useState(false);
  const [setupMode, setSetupMode] = useState(false);
  const [principalName, setPrincipalName] = useState('');

  const { signIn, role, mustChangePassword, refreshProfile } = useAuth();
  const { settings } = useSchool();
  const navigate = useNavigate();

  useEffect(() => {
    if (!supabase) return;
    supabase
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .then(({ count, error: countErr }) => {
        if (!countErr && count === 0) {
          setCanBootstrapPrincipal(true);
        }
      });
  }, []);

  useEffect(() => {
    if (role) {
      if (mustChangePassword) {
        navigate('/change-password', { replace: true });
      } else {
        navigate(ROLE_HOME[role] || '/', { replace: true });
      }
    }
  }, [role, mustChangePassword, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setError(err.message || 'Invalid login credentials');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapPrincipal = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    setSubmitting(true);
    try {
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: principalName.trim() || 'School Principal',
            role: 'principal',
            staff_id: 'PRN-001',
            must_change_password: false,
          },
        },
      });
      if (signUpErr) throw signUpErr;

      if (data?.user && data?.session) {
        await supabase.from('profiles').upsert({
          id: data.user.id,
          full_name: principalName.trim() || 'School Principal',
          email: email.trim(),
          role: 'principal',
          staff_id: 'PRN-001',
          designation: 'Principal',
          is_active: true,
          must_change_password: false,
        });
        await refreshProfile();
        setCanBootstrapPrincipal(false);
        setSetupMode(false);
      } else {
        setInfo(
          'Principal account created! If email confirmation is enabled in Supabase Auth, verify your email then sign in.'
        );
        setSetupMode(false);
      }
    } catch (err) {
      setError(err.message || 'Failed to initialize Principal account');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
      <div className="bg-white rounded-2xl shadow-lg border border-slate-200 max-w-md w-full p-8">
        <Link to="/" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-primary mb-6">
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Homepage</span>
        </Link>

        <h1 className="text-2xl font-bold text-slate-900">{settings?.school_name}</h1>
        <p className="text-sm text-slate-500 mt-1 mb-6">
          {setupMode
            ? 'Initialize the first Principal super-admin account'
            : 'Sign in with your Principal, Teacher, Admin, or Student credentials'}
        </p>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {info && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            {info}
          </div>
        )}

        {setupMode ? (
          <form onSubmit={handleBootstrapPrincipal} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Principal Full Name</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={principalName}
                  onChange={(e) => setPrincipalName(e.target.value)}
                  placeholder="Dr. Adebayo Ogunleye"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Principal Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="principal@school.edu.ng"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password (min 8 chars)</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg bg-primary text-white font-semibold text-sm hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? 'Creating Principal Account...' : 'Create Principal Account'}
            </button>

            <button
              type="button"
              onClick={() => setSetupMode(false)}
              className="w-full text-xs text-slate-500 hover:text-slate-800"
            >
              Cancel & Return to Sign In
            </button>
          </form>
        ) : (
          <>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@school.edu.ng"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-lg bg-primary text-white font-semibold text-sm hover:opacity-90 disabled:opacity-50"
              >
                {submitting ? 'Signing in...' : 'Sign In'}
              </button>
            </form>

            {canBootstrapPrincipal && (
              <div className="mt-6 pt-4 border-t border-slate-100 text-center">
                <button
                  type="button"
                  onClick={() => setSetupMode(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>First-Time Setup: Create Principal Account</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
