import React from 'react';
import { useWms } from '../context/WmsContext';
import { StatusBadge } from './StatusBadge';
import { CategoryBadge } from './CategoryBadge';
import { VuiProgressBar } from './VuiProgressBar';

export const CellCard = ({ cell, isGantryHere, onSelect }) => {
  const { gantry } = useWms();
  const isScanningThis = gantry.isMoving && gantry.targetCellId === cell.id;

  const handleVerifyPhotoClick = (e) => {
    e.stopPropagation();
    onSelect(cell.id);
  };

  const borderClass =
    cell.status === 'MISMATCH'
      ? 'border-red-300'
      : cell.status === 'PENDING'
      ? 'border-amber-300'
      : cell.status === 'UNCERTAIN'
      ? 'border-purple-300'
      : 'border-slate-200';

  return (
    <div
      onClick={() => onSelect(cell.id)}
      className={`bg-white rounded-lg border p-4 cursor-pointer flex flex-col justify-between ${borderClass} ${
        isGantryHere ? 'ring-1 ring-blue-500' : ''
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded bg-slate-800 text-white font-mono font-semibold text-xs shrink-0">
              {cell.id}
            </span>
            <div className="min-w-0">
              <h4
                className="text-sm font-medium text-slate-900 truncate"
                title={cell.productName}
              >
                {cell.productName}
              </h4>
              <div className="text-xs font-mono text-slate-500 truncate">{cell.sku}</div>
            </div>
          </div>
          <StatusBadge status={cell.status} size="sm" />
        </div>

        <div className="grid grid-cols-2 gap-2 my-3 pt-2 border-t border-slate-100">
          <div>
            <div className="text-[11px] text-slate-500 mb-1">Expected</div>
            <CategoryBadge category={cell.expectedCategory} size="xs" />
          </div>
          <div>
            <div className="text-[11px] text-slate-500 mb-1">Observed</div>
            <CategoryBadge category={cell.observedCategory} size="xs" />
          </div>
        </div>

        <div className="mb-3">
          <VuiProgressBar score={cell.vuiScore} size="sm" />
        </div>

        {cell.queueReason && (
          <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1.5 mb-3 line-clamp-2">
            {cell.queueReason}
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 mt-auto">
        <span className="text-xs text-slate-400">
          {cell.lastVerifiedMinutesAgo === 0
            ? 'Just now'
            : `${cell.lastVerifiedMinutesAgo}m ago`}
        </span>

        <button
          onClick={handleVerifyPhotoClick}
          className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 text-xs font-medium cursor-pointer"
        >
          {isScanningThis ? 'Analyzing...' : 'Verify Photo'}
        </button>
      </div>
    </div>
  );
};
