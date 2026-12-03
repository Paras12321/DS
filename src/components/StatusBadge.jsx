import React from 'react';

export const StatusBadge = ({ status, size = 'md' }) => {
  const configs = {
    VERIFIED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
    MISMATCH: 'bg-red-50 text-red-700 border-red-200',
    UNCERTAIN: 'bg-purple-50 text-purple-700 border-purple-200',
    QUEUED: 'bg-blue-50 text-blue-700 border-blue-200',
    SCANNING: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    COMPLETED: 'bg-slate-100 text-slate-700 border-slate-200',
  };

  const style = configs[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  const sizeClass =
    size === 'sm'
      ? 'text-[11px] px-2 py-0.5'
      : size === 'lg'
      ? 'text-xs px-3 py-1'
      : 'text-xs px-2 py-0.5';

  return (
    <span className={`inline-flex items-center rounded border font-medium ${style} ${sizeClass}`}>
      {status || 'UNKNOWN'}
    </span>
  );
};
