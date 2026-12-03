import React from 'react';
import { useWms } from '../context/WmsContext';
import { RotateCcw, LogOut } from 'lucide-react';

export const Navbar = ({ currentUser, onLogout }) => {
  const {
    activeTab,
    setActiveTab,
    hardwareStatus,
    queue,
    kpis,
    resetToMockDefaults,
  } = useWms();

  const navItems = [
    { id: 'visualizer', label: 'Rack' },
    { id: 'transactions', label: 'Transactions' },
    {
      id: 'queue',
      label: 'Queue',
      badge: queue.length > 0 ? queue.length : null,
    },
    {
      id: 'audit',
      label: 'Audit Log',
      badge: kpis.activeDiscrepancies > 0 ? kpis.activeDiscrepancies : null,
      badgeTone: 'bg-red-100 text-red-700',
    },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6 overflow-x-auto">
          <span className="font-semibold text-slate-900 text-sm whitespace-nowrap">
            SmartPick WMS
          </span>

          <nav className="flex items-center gap-1">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`px-3 py-1.5 text-sm rounded-md whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-slate-100 text-slate-900 font-medium'
                      : 'text-slate-600'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.badge && (
                    <span
                      className={`text-xs px-1.5 py-0.5 rounded font-medium leading-none ${
                        item.badgeTone || 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3 text-xs shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-slate-500">
            <span
              className={`w-2 h-2 rounded-full ${
                hardwareStatus.isLiveConnected ? 'bg-emerald-500' : 'bg-amber-400'
              }`}
            />
            <span>{hardwareStatus.isLiveConnected ? 'API connected' : 'Offline'}</span>
          </span>

          <button
            onClick={resetToMockDefaults}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-slate-600 cursor-pointer"
            title="Reset demo data"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Reset</span>
          </button>

          {currentUser && (
            <div className="flex items-center gap-2 pl-3 border-l border-slate-200">
              <span className="text-slate-700 font-medium hidden sm:inline">
                {currentUser.username}
              </span>
              <button
                onClick={onLogout}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-slate-600 cursor-pointer"
                title="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
