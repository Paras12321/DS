import React, { useRef, useState, useEffect } from 'react';
import { useWms } from '../context/WmsContext';
import { BACKEND_ORIGIN } from '../services/wmsApi';
import { StatusBadge } from './StatusBadge';
import { CategoryBadge } from './CategoryBadge';
import { VuiProgressBar } from './VuiProgressBar';
import { StorageBinImage } from './StorageBinImage';
import { X, Upload, ImagePlus } from 'lucide-react';

export const CellDetailModal = ({ cellId, onClose }) => {
  const {
    cells,
    scanCell,
    uploadCellPhoto,
    uploadCellBaseline,
    captureTimestamps,
    transactions,
    auditLogs,
    gantry,
  } = useWms();

  const photoInputRef = useRef(null);
  const baselineInputRef = useRef(null);

  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isUploadingBaseline, setIsUploadingBaseline] = useState(false);
  const [baselineNotice, setBaselineNotice] = useState(null);
  const [uploadError, setUploadError] = useState(null);
  const [imgCacheBuster, setImgCacheBuster] = useState(() => Date.now());
  const [imgLoadFailed, setImgLoadFailed] = useState(false);

  const cell = cells.find((c) => c.id === cellId);
  const contextTs = captureTimestamps?.[cellId];

  useEffect(() => {
    setImgLoadFailed(false);
    setUploadError(null);
    setBaselineNotice(null);
    setImgCacheBuster(contextTs || Date.now());
  }, [cellId, contextTs]);

  if (!cell) return null;

  const cellTransactions = transactions.filter((t) => t.cellId === cell.id).slice(0, 4);
  const latestAuditWithImg = auditLogs.find((a) => a.cellId === cell.id && a.imagePath);
  const captureUrl = latestAuditWithImg?.imagePath
    ? `${BACKEND_ORIGIN}${latestAuditWithImg.imagePath}?t=${imgCacheBuster}`
    : `${BACKEND_ORIGIN}/captures/${cell.id}_latest.jpg?t=${imgCacheBuster}`;

  const handlePhotoSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploadingPhoto(true);
    setUploadError(null);
    try {
      await uploadCellPhoto(cell.id, file);
      setImgLoadFailed(false);
      setImgCacheBuster(Date.now());
    } catch (err) {
      setUploadError(err.message || 'Failed to upload bin photo');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleBaselineSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploadingBaseline(true);
    setUploadError(null);
    setBaselineNotice(null);
    try {
      await uploadCellBaseline(cell.id, file);
      setBaselineNotice('Empty baseline saved');
    } catch (err) {
      setUploadError(err.message || 'Failed to save baseline');
    } finally {
      setIsUploadingBaseline(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
      <div className="bg-white rounded-lg shadow-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-3">
            <span className="w-8 h-8 rounded bg-slate-800 text-white font-mono font-semibold text-sm flex items-center justify-center">
              {cell.id}
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-slate-900">{cell.productName}</h3>
                <StatusBadge status={cell.status} size="sm" />
              </div>
              <div className="text-xs font-mono text-slate-500">{cell.sku}</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded text-slate-400 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-slate-50 p-3 rounded-md border border-slate-200">
              <span className="text-xs text-slate-500 block mb-1">Expected</span>
              <CategoryBadge category={cell.expectedCategory} size="sm" />
            </div>

            <div className="bg-slate-50 p-3 rounded-md border border-slate-200">
              <span className="text-xs text-slate-500 block mb-1">Observed</span>
              <CategoryBadge category={cell.observedCategory} size="sm" />
            </div>

            <div className="bg-slate-50 p-3 rounded-md border border-slate-200">
              <span className="text-xs text-slate-500 block mb-1">Delta (ΔS)</span>
              <span
                className={`text-lg font-semibold font-mono ${
                  cell.discrepancyDelta ? 'text-red-600' : 'text-slate-800'
                }`}
              >
                {cell.discrepancyDelta || 0}
              </span>
            </div>
          </div>

          <div className="bg-slate-50 p-3 rounded-md border border-slate-200">
            <VuiProgressBar score={cell.vuiScore} size="md" />
            {cell.queueReason && (
              <p className="mt-2 text-xs text-amber-800">{cell.queueReason}</p>
            )}
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <h4 className="text-xs font-medium text-slate-700">Bin Photo (Cell {cell.id})</h4>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoSelected}
                  className="hidden"
                />
                <input
                  ref={baselineInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleBaselineSelected}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={isUploadingPhoto || isUploadingBaseline}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isUploadingPhoto ? 'Analyzing...' : 'Upload Bin Photo'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => baselineInputRef.current?.click()}
                  disabled={isUploadingPhoto || isUploadingBaseline}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-white text-slate-700 border border-slate-300 cursor-pointer disabled:opacity-50"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{isUploadingBaseline ? 'Saving...' : 'Set Empty Baseline'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => scanCell(cell.id)}
                  disabled={gantry.isMoving || isUploadingPhoto}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-white text-slate-600 border border-slate-300 cursor-pointer disabled:opacity-50"
                >
                  Simulate
                </button>
              </div>
            </div>

            {baselineNotice && (
              <div className="mb-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-3 py-1.5">
                {baselineNotice}
              </div>
            )}

            {uploadError && (
              <div className="mb-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-1.5">
                {uploadError}
              </div>
            )}

            {!imgLoadFailed ? (
              <div className="rounded-md overflow-hidden border border-slate-200 bg-slate-900">
                <img
                  src={captureUrl}
                  alt={`Cell ${cell.id} verified frame`}
                  onError={() => setImgLoadFailed(true)}
                  className="w-full h-56 object-contain bg-slate-950 block"
                />
              </div>
            ) : (
              <StorageBinImage
                category={cell.observedCategory}
                productName={cell.productName}
                sku={cell.sku}
                status={cell.status}
              />
            )}
          </div>

          <div>
            <h4 className="text-xs font-medium text-slate-700 mb-2">Recent Transactions</h4>
            {cellTransactions.length === 0 ? (
              <p className="text-xs text-slate-400">No recent transactions for this cell.</p>
            ) : (
              <div className="space-y-1.5">
                {cellTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between p-2.5 rounded-md bg-slate-50 border border-slate-200 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-medium text-slate-800">{tx.type}</span>
                      <span className="text-slate-500 truncate">{tx.notes}</span>
                    </div>
                    <span className="text-slate-400 font-mono shrink-0 ml-2">
                      {new Date(tx.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
