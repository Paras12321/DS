import React, { useState, useMemo } from 'react';
import { useWms } from '../context/WmsContext';
import { BACKEND_ORIGIN } from '../services/wmsApi';
import { CategoryBadge } from '../components/CategoryBadge';
import { StatusBadge } from '../components/StatusBadge';
import { CellDetailModal } from '../components/CellDetailModal';
import { StorageBinImage } from '../components/StorageBinImage';

export const AuditVisionLog = () => {
  const { auditLogs } = useWms();

  const [filterOutcome, setFilterOutcome] = useState('ALL');
  const [selectedCellId, setSelectedCellId] = useState(null);
  const [brokenImageIds, setBrokenImageIds] = useState({});

  const filteredLogs = useMemo(() => {
    return auditLogs.filter((log) => {
      if (filterOutcome === 'ALL') return true;
      if (filterOutcome === 'VERIFIED') return log.decisionOutcome === 'VERIFIED';
      if (filterOutcome === 'MISMATCH') return log.decisionOutcome.includes('MISMATCH');
      if (filterOutcome === 'UNCERTAIN') return log.decisionOutcome.includes('UNCERTAIN');
      return true;
    });
  }, [auditLogs, filterOutcome]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Audit & Vision Log</h1>
          <p className="text-sm text-slate-500">
            Recent bin verifications and discrepancy checks
          </p>
        </div>

        <select
          value={filterOutcome}
          onChange={(e) => setFilterOutcome(e.target.value)}
          className="text-xs bg-white border border-slate-300 rounded-md px-3 py-1.5 text-slate-700 self-start sm:self-auto"
        >
          <option value="ALL">All outcomes ({auditLogs.length})</option>
          <option value="VERIFIED">Verified</option>
          <option value="MISMATCH">Mismatch</option>
          <option value="UNCERTAIN">Uncertain</option>
        </select>
      </div>

      <div className="space-y-4">
        {filteredLogs.map((log) => {
          const isMismatch = log.decisionOutcome.includes('MISMATCH');
          const isUncertain = log.decisionOutcome.includes('UNCERTAIN');
          const statusKey = isMismatch ? 'MISMATCH' : isUncertain ? 'UNCERTAIN' : 'VERIFIED';

          return (
            <div
              key={log.id}
              className={`bg-white rounded-lg border p-4 ${
                isMismatch
                  ? 'border-red-300'
                  : isUncertain
                  ? 'border-purple-300'
                  : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setSelectedCellId(log.cellId)}
                    className="w-8 h-8 rounded bg-slate-800 text-white font-mono font-semibold text-xs cursor-pointer"
                  >
                    {log.cellId}
                  </button>
                  <div>
                    <div className="text-xs font-medium text-slate-900">
                      <span className="font-mono text-slate-500 mr-2">{log.id}</span>
                      {log.productName}
                    </div>
                    <div className="text-xs text-slate-400 font-mono">
                      {log.sku} · {new Date(log.timestamp).toLocaleString()}
                    </div>
                  </div>
                </div>

                <StatusBadge status={statusKey} size="sm" />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-5">
                  {log.imagePath && !brokenImageIds[log.id] ? (
                    <div className="rounded-md overflow-hidden border border-slate-200 bg-slate-950">
                      <img
                        src={`${BACKEND_ORIGIN}${log.imagePath}?t=${encodeURIComponent(log.timestamp || log.id)}`}
                        alt={`Cell ${log.cellId} capture`}
                        onError={() =>
                          setBrokenImageIds((prev) => ({ ...prev, [log.id]: true }))
                        }
                        className="w-full h-48 object-contain block"
                      />
                    </div>
                  ) : (
                    <StorageBinImage
                      category={log.observedCategory}
                      productName={log.productName}
                      sku={log.sku}
                      status={statusKey}
                    />
                  )}
                </div>

                <div className="lg:col-span-7 space-y-3">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="bg-slate-50 p-2.5 rounded-md border border-slate-200">
                      <span className="text-xs text-slate-500 block mb-1">Expected</span>
                      <CategoryBadge category={log.expectedCategory} size="sm" />
                    </div>

                    <div className="bg-slate-50 p-2.5 rounded-md border border-slate-200">
                      <span className="text-xs text-slate-500 block mb-1">Observed</span>
                      <CategoryBadge category={log.observedCategory} size="sm" />
                    </div>

                    <div className="bg-slate-50 p-2.5 rounded-md border border-slate-200">
                      <span className="text-xs text-slate-500 block mb-1">Delta (ΔS)</span>
                      <span
                        className={`text-base font-semibold font-mono ${
                          log.discrepancySeverity > 0 ? 'text-red-600' : 'text-slate-800'
                        }`}
                      >
                        {log.discrepancySeverity}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs text-slate-600">
                    <div className="p-2 rounded bg-slate-50 border border-slate-200">
                      Blur: <span className="font-mono font-medium text-slate-800">{log.imageQuality.laplacianBlur}</span>
                    </div>
                    <div className="p-2 rounded bg-slate-50 border border-slate-200">
                      Brightness: <span className="font-mono font-medium text-slate-800">{log.imageQuality.brightness}/255</span>
                    </div>
                    <div className="p-2 rounded bg-slate-50 border border-slate-200">
                      Retries: <span className="font-mono font-medium text-slate-800">{log.retries}/{log.maxRetries}</span>
                    </div>
                  </div>

                  {log.notes && (
                    <div className="bg-slate-50 p-2.5 rounded-md border border-slate-200 text-xs text-slate-600">
                      {log.notes}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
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
