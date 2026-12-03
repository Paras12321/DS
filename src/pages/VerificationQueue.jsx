import React, { useState } from 'react';
import { useWms } from '../context/WmsContext';
import { ArrowUpCircle, Trash2 } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { VuiProgressBar } from '../components/VuiProgressBar';
import { CellDetailModal } from '../components/CellDetailModal';

export const VerificationQueue = () => {
  const {
    queue,
    prioritizeQueueItem,
    removeFromQueue,
    simulateNextScan,
    gantry,
  } = useWms();

  const [selectedCellId, setSelectedCellId] = useState(null);

  const criticalCount = queue.filter((q) => q.vuiScore >= 0.8).length;
  const topItem = queue[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Verification Queue</h1>
          <p className="text-sm text-slate-500">
            Sorted by VUI priority ({queue.length} waiting, {criticalCount} high urgency
            {topItem ? `, next: ${topItem.cellId}` : ''})
          </p>
        </div>

        <button
          onClick={simulateNextScan}
          disabled={queue.length === 0 || gantry.isMoving}
          className="px-3.5 py-2 rounded-md bg-blue-600 disabled:opacity-50 text-white text-xs font-medium cursor-pointer self-start sm:self-auto"
        >
          Simulate Next Check
        </button>
      </div>

      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        {queue.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Queue is empty. All cells are verified.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-2.5 px-4 w-16">Rank</th>
                  <th className="py-2.5 px-4">Cell</th>
                  <th className="py-2.5 px-4">Product / SKU</th>
                  <th className="py-2.5 px-4">Reason</th>
                  <th className="py-2.5 px-4">VUI</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {queue.map((item, idx) => {
                  const isTop = idx === 0;
                  const isScanning = gantry.isMoving && gantry.targetCellId === item.cellId;

                  return (
                    <tr key={item.id}>
                      <td className="py-3 px-4 font-mono text-slate-700">#{idx + 1}</td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          onClick={() => setSelectedCellId(item.cellId)}
                          className="inline-flex items-center justify-center w-7 h-7 rounded bg-slate-800 text-white font-mono font-semibold cursor-pointer"
                        >
                          {item.cellId}
                        </button>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{item.productName}</div>
                        <div className="font-mono text-slate-500">{item.sku}</div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="text-slate-700">{item.triggerReason}</div>
                        <div className="text-slate-400 font-mono mt-0.5">
                          {new Date(item.queuedAt).toLocaleTimeString()}
                        </div>
                      </td>

                      <td className="py-3 px-4 w-40">
                        <VuiProgressBar score={item.vuiScore} size="sm" />
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge
                          status={isScanning ? 'SCANNING' : item.status}
                          size="sm"
                        />
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => prioritizeQueueItem(item.id)}
                            disabled={isTop || gantry.isMoving}
                            className="p-1.5 rounded border border-slate-200 text-slate-600 cursor-pointer disabled:opacity-30"
                            title="Move to top"
                          >
                            <ArrowUpCircle className="w-4 h-4" />
                          </button>

                          <button
                            onClick={() => setSelectedCellId(item.cellId)}
                            disabled={gantry.isMoving}
                            className="px-2.5 py-1 rounded bg-blue-600 text-white font-medium cursor-pointer disabled:opacity-40"
                          >
                            Verify Photo
                          </button>

                          <button
                            onClick={() => removeFromQueue(item.id)}
                            disabled={gantry.isMoving}
                            className="p-1.5 rounded border border-slate-200 text-slate-400 cursor-pointer"
                            title="Remove from queue"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedCellId && (
        <CellDetailModal
          cellId={selectedCellId}
          onClose={() => setSelectedCellId(null)}
        />
      )}
    </div>
  );
};
