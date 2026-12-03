import React, { useState, useMemo } from 'react';
import { useWms } from '../context/WmsContext';
import { Search, Download } from 'lucide-react';
import { VuiProgressBar } from '../components/VuiProgressBar';
import { CellDetailModal } from '../components/CellDetailModal';

export const TransactionLedger = () => {
  const { transactions, scanCell, gantry } = useWms();

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [impactFilter, setImpactFilter] = useState('ALL');
  const [selectedCellId, setSelectedCellId] = useState(null);

  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      const matchesSearch =
        tx.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        tx.cellId.toLowerCase().includes(searchQuery.toLowerCase()) ||
        tx.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (tx.notes && tx.notes.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesType = typeFilter === 'ALL' || tx.type === typeFilter;

      const matchesImpact =
        impactFilter === 'ALL' ||
        (impactFilter === 'QUEUED' && tx.queueImpact.includes('Queued')) ||
        (impactFilter === 'ROUTINE' && !tx.queueImpact.includes('Queued'));

      return matchesSearch && matchesType && matchesImpact;
    });
  }, [transactions, searchQuery, typeFilter, impactFilter]);

  const handleExportCSV = () => {
    const headers = 'Transaction ID,Timestamp,Cell ID,SKU,Type,Quantity,Calculated VUI,Queue Impact,Notes\n';
    const rows = filteredTransactions
      .map(
        (t) =>
          `"${t.id}","${t.timestamp}","${t.cellId}","${t.sku}","${t.type}",${t.quantity},${t.calculatedVui},"${t.queueImpact}","${t.notes || ''}"`
      )
      .join('\n');
    const blob = new Blob([headers + rows], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smartpick-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  const typeBadges = {
    PICK: 'bg-blue-50 text-blue-700 border-blue-200',
    PUT_AWAY: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    CANCELLATION: 'bg-red-50 text-red-700 border-red-200',
    MANUAL_ADJUST: 'bg-amber-50 text-amber-700 border-amber-200',
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Transactions</h1>
          <p className="text-sm text-slate-500">
            {transactions.length} logged inventory events
          </p>
        </div>

        <button
          onClick={handleExportCSV}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white text-slate-700 text-xs font-medium border border-slate-300 cursor-pointer self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5 text-slate-500" />
          <span>Export CSV</span>
        </button>
      </div>

      <div className="bg-white rounded-lg border border-slate-200 p-3 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search ID, SKU, cell, or notes..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-md text-slate-900"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-slate-700"
          >
            <option value="ALL">All types</option>
            <option value="PICK">PICK (-)</option>
            <option value="PUT_AWAY">PUT_AWAY (+)</option>
            <option value="CANCELLATION">CANCELLATION</option>
            <option value="MANUAL_ADJUST">MANUAL_ADJUST</option>
          </select>

          <select
            value={impactFilter}
            onChange={(e) => setImpactFilter(e.target.value)}
            className="text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-slate-700"
          >
            <option value="ALL">All impacts</option>
            <option value="QUEUED">Queued only</option>
            <option value="ROUTINE">Routine only</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                <th className="py-2.5 px-4">ID</th>
                <th className="py-2.5 px-4">Time</th>
                <th className="py-2.5 px-4">Cell</th>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4">Qty</th>
                <th className="py-2.5 px-4">VUI</th>
                <th className="py-2.5 px-4">Impact / Notes</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTransactions.map((tx) => {
                const isHighRisk = tx.type === 'CANCELLATION' || tx.type === 'MANUAL_ADJUST';

                return (
                  <tr
                    key={tx.id}
                    className="cursor-pointer"
                    onClick={() => setSelectedCellId(tx.cellId)}
                  >
                    <td className="py-3 px-4 font-mono text-slate-900 whitespace-nowrap">
                      {tx.id}
                    </td>

                    <td className="py-3 px-4 text-slate-500 whitespace-nowrap font-mono">
                      {new Date(tx.timestamp).toLocaleTimeString()}
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center justify-center w-6 h-6 rounded bg-slate-800 text-white font-mono text-xs">
                        {tx.cellId}
                      </span>
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-mono border ${
                          typeBadges[tx.type] || 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {tx.type}
                      </span>
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap font-mono">
                      <span
                        className={
                          tx.quantity > 0
                            ? 'text-emerald-700'
                            : tx.quantity < 0
                            ? 'text-red-700'
                            : 'text-slate-700'
                        }
                      >
                        {tx.quantity > 0 ? `+${tx.quantity}` : tx.quantity}
                      </span>
                      <span className="text-slate-400 ml-1">({tx.recordedBalanceAfter})</span>
                    </td>

                    <td className="py-3 px-4 w-36">
                      <VuiProgressBar score={tx.calculatedVui} showLabel={true} size="sm" />
                    </td>

                    <td className="py-3 px-4">
                      <div className={isHighRisk ? 'text-red-700 font-medium' : 'text-slate-700'}>
                        {tx.queueImpact}
                      </div>
                      {tx.notes && (
                        <div className="text-slate-400 truncate max-w-xs mt-0.5">{tx.notes}</div>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          scanCell(tx.cellId);
                        }}
                        disabled={gantry.isMoving}
                        className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 font-medium cursor-pointer disabled:opacity-40"
                      >
                        Check {tx.cellId}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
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
