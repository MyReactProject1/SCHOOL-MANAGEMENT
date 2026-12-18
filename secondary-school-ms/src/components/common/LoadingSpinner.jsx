import React from 'react';

export default function LoadingSpinner({ fullScreen = false }) {
  const spinner = (
    <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
  );

  if (fullScreen) {
    return <div className="min-h-screen flex items-center justify-center bg-slate-50">{spinner}</div>;
  }

  return <div className="py-8 flex justify-center">{spinner}</div>;
}
