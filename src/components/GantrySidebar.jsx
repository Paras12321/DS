import React, { useState } from 'react';
import { useWms } from '../context/WmsContext';

export const GantrySidebar = () => {
  const {
    cells,
    gantry,
    kpis,
    executeTransaction,
    runFullRackAudit,
    homeGantry,
    getCategoryFromQuantity,
  } = useWms();

  const [selectedCellId, setSelectedCellId] = useState('B2');
  const [txType, setTxType] = useState('CANCELLATION');
  const [quantity, setQuantity] = useState(2);
  const [operator, setOperator] = useState('Operator #3');
  const [notes, setNotes] = useState('Order cancelled after picking started');

  const targetCell = cells.find((c) => c.id === selectedCellId);

  const calculatedPreviewQty = targetCell
    ? Math.max(
        0,
        targetCell.quantity +
          (txType === 'PICK' || (txType === 'MANUAL_ADJUST' && quantity < 0)
            ? -Math.abs(quantity)
            : Math.abs(quantity))
      )
    : 0;

  const handleTransactionSubmit = (e) => {
    e.preventDefault();
    if (!targetCell) return;

    executeTransaction({
      cellId: selectedCellId,
      type: txType,
      quantity:
        txType === 'PICK' ? -Math.abs(quantity) : Math.abs(quantity),
      operator,
      notes,
    });
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <div className="text-xs text-slate-500">Total Audits</div>
          <div className="text-xl font-semibold text-slate-900 mt-0.5 font-mono">
            {kpis.totalScans}
          </div>
        </div>

        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <div className="text-xs text-slate-500">Checks Saved</div>
          <div className="text-xl font-semibold text-emerald-700 mt-0.5 font-mono">
            {kpis.movementsSavedPct}%
          </div>
        </div>

        <div className="bg-white p-3 rounded-lg border border-slate-200">
          <div className="text-xs text-slate-500">Mismatches</div>
          <div
            className={`text-xl font-semibold mt-0.5 font-mono ${
              kpis.activeDiscrepancies > 0 ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {kpis.activeDiscrepancies}
          </div>
        </div>
      </div>

      {/* Batch Check Controls */}
      <div className="bg-white rounded-lg border border-slate-200 p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-medium text-slate-900">Batch Verification</h3>
          <span className="text-xs text-slate-500">
            {gantry.isMoving
              ? 'Running...'
              : gantry.currentCellId === 'HOME'
              ? 'Idle'
              : `Last: ${gantry.currentCellId}`}
          </span>
        </div>

        <p className="text-xs text-slate-500 mb-3 truncate">{gantry.statusText}</p>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={runFullRackAudit}
            disabled={gantry.isMoving}
            className="px-3 py-2 rounded-md bg-blue-600 disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
          >
            Run Batch Audit
          </button>

          <button
            onClick={homeGantry}
            disabled={gantry.isMoving}
            className="px-3 py-2 rounded-md bg-white disabled:opacity-50 text-slate-700 text-xs font-medium border border-slate-300 cursor-pointer"
          >
            Reset Active
          </button>
        </div>
      </div>

      {/* Quick Transaction Form */}
      <div className="bg-white rounded-lg border border-slate-200 p-4">
        <h3 className="text-sm font-medium text-slate-900 mb-3">Log Transaction</h3>

        <form onSubmit={handleTransactionSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Cell</label>
              <select
                value={selectedCellId}
                onChange={(e) => setSelectedCellId(e.target.value)}
                className="w-full text-xs bg-white border border-slate-300 rounded-md p-2 font-mono text-slate-800"
              >
                {cells.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} — {c.productName.split(' ')[0]} [{c.expectedCategory}]
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">Type</label>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value)}
                className="w-full text-xs bg-white border border-slate-300 rounded-md p-2 text-slate-800"
              >
                <option value="PICK">PICK (-)</option>
                <option value="PUT_AWAY">PUT_AWAY (+)</option>
                <option value="CANCELLATION">CANCELLATION</option>
                <option value="MANUAL_ADJUST">MANUAL_ADJUST</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Quantity</label>
              <input
                type="number"
                min="1"
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
                className="w-full text-xs border border-slate-300 rounded-md p-2 font-mono text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">Operator</label>
              <input
                type="text"
                value={operator}
                onChange={(e) => setOperator(e.target.value)}
                className="w-full text-xs border border-slate-300 rounded-md p-2 text-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-600 mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Reason or reference"
              className="w-full text-xs border border-slate-300 rounded-md p-2 text-slate-800"
            />
          </div>

          {targetCell && (
            <div className="p-2.5 rounded-md bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="flex justify-between text-slate-600">
                <span>Expected Category:</span>
                <span className="font-mono text-slate-900">
                  {targetCell.expectedCategory} → {getCategoryFromQuantity(calculatedPreviewQty)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Queue Effect:</span>
                <span
                  className={
                    txType === 'CANCELLATION' || txType === 'MANUAL_ADJUST'
                      ? 'text-red-600 font-medium'
                      : 'text-slate-600'
                  }
                >
                  {txType === 'CANCELLATION' || txType === 'MANUAL_ADJUST'
                    ? 'Adds to priority queue'
                    : 'No immediate check'}
                </span>
              </div>
            </div>
          )}

          <button
            type="submit"
            className="w-full py-2 rounded-md bg-slate-900 text-white text-xs font-medium cursor-pointer"
          >
            Submit Transaction
          </button>
        </form>
      </div>
    </div>
  );
};
