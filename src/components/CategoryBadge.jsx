import React from 'react';

export const CategoryBadge = ({ category, size = 'sm' }) => {
  const configs = {
    EMPTY: 'bg-slate-100 text-slate-700 border-slate-200',
    VERY_LOW: 'bg-amber-50 text-amber-800 border-amber-200',
    LOW: 'bg-sky-50 text-sky-800 border-sky-200',
    MEDIUM: 'bg-blue-50 text-blue-800 border-blue-200',
    HIGH: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    UNCERTAIN: 'bg-purple-50 text-purple-800 border-purple-200',
  };

  const style = configs[category] || configs.EMPTY;
  const sizeClass =
    size === 'xs' ? 'text-[11px] px-1.5 py-0.5' : 'text-xs px-2 py-0.5';

  return (
    <span className={`inline-block rounded border font-mono font-medium ${style} ${sizeClass}`}>
      {category}
    </span>
  );
};
