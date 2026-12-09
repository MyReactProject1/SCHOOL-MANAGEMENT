import React from 'react';
import { Link } from 'react-router-dom';
import { GraduationCap, ShieldCheck, BookOpen, CreditCard, ArrowRight } from 'lucide-react';
import { useSchool } from '../../contexts/SchoolContext';

export default function LandingPage() {
  const { settings, branding } = useSchool();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {branding?.logo_url ? (
              <img src={branding.logo_url} alt="Logo" className="h-10 w-10 rounded object-contain" />
            ) : (
              <GraduationCap className="h-8 w-8 text-primary" />
            )}
            <div>
              <h1 className="font-bold text-slate-900 text-base sm:text-lg leading-tight">
                {settings?.school_name}
              </h1>
              <p className="text-xs text-slate-500 hidden sm:block">{settings?.motto}</p>
            </div>
          </div>

          <Link
            to="/login"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-white text-sm font-medium hover:opacity-90"
          >
            <span>Portal Login</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </header>

      <main className="flex-1">
        <section className="py-16 sm:py-24 px-4 text-center max-w-4xl mx-auto">
          <span className="inline-block px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold mb-4">
            Official School Management Portal
          </span>
          <h2 className="text-3xl sm:text-5xl font-extrabold text-slate-900 tracking-tight">
            {settings?.school_name}
          </h2>
          <p className="mt-4 text-lg text-slate-600 max-w-2xl mx-auto">
            {settings?.motto}. Access student academic records, termly report cards, attendance tracking, and school fee billing in one unified platform.
          </p>
          <div className="mt-8 flex justify-center gap-4">
            <Link
              to="/login"
              className="px-6 py-3 rounded-lg bg-primary text-white font-semibold hover:opacity-90 shadow-sm"
            >
              Sign In to Portal
            </Link>
          </div>
        </section>

        <section className="max-w-6xl mx-auto px-4 pb-20 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <BookOpen className="w-8 h-8 text-primary mb-3" />
            <h3 className="font-bold text-slate-900">Academic & Results</h3>
            <p className="text-sm text-slate-600 mt-1">
              Automated CA and examination computation with instant downloadable PDF report cards.
            </p>
          </div>
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <CreditCard className="w-8 h-8 text-primary mb-3" />
            <h3 className="font-bold text-slate-900">Fees & Digital Receipts</h3>
            <p className="text-sm text-slate-600 mt-1">
              Transparent termly fee invoicing, payment tracking, and official verifiable receipts.
            </p>
          </div>
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <ShieldCheck className="w-8 h-8 text-primary mb-3" />
            <h3 className="font-bold text-slate-900">Role-Based Portals</h3>
            <p className="text-sm text-slate-600 mt-1">
              Dedicated dashboards for Principal, Student Administration, Bursary/Finance, and Students.
            </p>
          </div>
        </section>
      </main>

      <footer className="bg-secondary text-slate-300 py-8 px-4 text-center text-sm">
        <p className="font-semibold text-white">{settings?.school_name}</p>
        <p className="text-xs mt-1">{settings?.address} • {settings?.email} • {settings?.phone}</p>
      </footer>
    </div>
  );
}
