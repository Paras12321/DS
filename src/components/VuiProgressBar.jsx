import React from 'react';

export const VuiProgressBar = ({ score, showLabel = true, size = 'md' }) => {
  const normalized = Math.min(1.0, Math.max(0.0, Number(score) || 0));
  const percentage = (normalized * 100).toFixed(0);

  let colorClass = 'bg-emerald-500';
  if (normalized >= 0.8) {
    colorClass = 'bg-red-500';
  } else if (normalized >= 0.5) {
    colorClass = 'bg-amber-500';
  } else if (normalized >= 0.3) {
    colorClass = 'bg-sky-500';
  }

  const heightClass = size === 'sm' ? 'h-1.5' : size === 'lg' ? 'h-2.5' : 'h-2';

  return (
    <div className="w-full">
      {showLabel && (
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="text-slate-500">VUI</span>
          <span className="font-mono text-slate-700 font-medium">
            {normalized.toFixed(2)}
          </span>
        </div>
      )}
      <div className={`w-full bg-slate-100 rounded-sm overflow-hidden ${heightClass}`}>
        <div
          className={`${colorClass} h-full`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
};
