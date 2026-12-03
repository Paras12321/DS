import React from 'react';
import { Camera } from 'lucide-react';

export const StorageBinImage = ({
  category = 'LOW',
  status = 'VERIFIED',
  className = '',
}) => {
  return (
    <div
      className={`w-full h-48 rounded-md bg-slate-50 border border-dashed border-slate-300 flex flex-col items-center justify-center text-center p-4 select-none ${className}`}
    >
      <Camera className="w-6 h-6 text-slate-400 mb-2" />
      <p className="text-xs font-medium text-slate-600">No bin photo captured yet</p>
      <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
        {category} · {status}
      </p>
    </div>
  );
};
