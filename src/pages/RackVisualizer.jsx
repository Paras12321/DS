import React, { useState } from 'react';
import { useWms } from '../context/WmsContext';
import { CellCard } from '../components/CellCard';
import { GantrySidebar } from '../components/GantrySidebar';
import { CellDetailModal } from '../components/CellDetailModal';

export const RackVisualizer = () => {
  const { cells, gantry } = useWms();
  const [modalCellId, setModalCellId] = useState(null);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Storage Rack (3×3)</h1>
          <p className="text-sm text-slate-500">
            Click a cell or choose Verify Photo to upload a bin image.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            Verified
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            Pending
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-red-500" />
            Mismatch
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-purple-500" />
            Uncertain
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {cells.map((cell) => (
              <CellCard
                key={cell.id}
                cell={cell}
                isGantryHere={gantry.currentCellId === cell.id}
                onSelect={(id) => setModalCellId(id)}
              />
            ))}
          </div>
        </div>

        <div className="xl:col-span-1">
          <GantrySidebar />
        </div>
      </div>

      {modalCellId && (
        <CellDetailModal
          cellId={modalCellId}
          onClose={() => setModalCellId(null)}
        />
      )}
    </div>
  );
};
