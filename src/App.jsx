import React, { useState } from 'react';
import { WmsProvider, useWms } from './context/WmsContext';
import { Navbar } from './components/Navbar';
import { RackVisualizer } from './pages/RackVisualizer';
import { TransactionLedger } from './pages/TransactionLedger';
import { VerificationQueue } from './pages/VerificationQueue';
import { AuditVisionLog } from './pages/AuditVisionLog';
import { SystemSettings } from './pages/SystemSettings';
import { AuthPage } from './pages/AuthPage';
import { wmsApi } from './services/wmsApi';

const AUTH_STORAGE_KEY = 'smartpick_auth';

const loadSavedAuth = () => {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.token && parsed?.user ? parsed : null;
  } catch {
    return null;
  }
};

const MainContent = () => {
  const { activeTab } = useWms();

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8">
      {activeTab === 'visualizer' && <RackVisualizer />}
      {activeTab === 'transactions' && <TransactionLedger />}
      {activeTab === 'queue' && <VerificationQueue />}
      {activeTab === 'audit' && <AuditVisionLog />}
      {activeTab === 'settings' && <SystemSettings />}
    </main>
  );
};

export function App() {
  const [auth, setAuth] = useState(loadSavedAuth);

  const handleAuthSuccess = (data) => {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(data));
    setAuth(data);
  };

  const handleLogout = () => {
    wmsApi.logout(auth?.token);
    localStorage.removeItem(AUTH_STORAGE_KEY);
    setAuth(null);
  };

  if (!auth) {
    return <AuthPage onAuthSuccess={handleAuthSuccess} />;
  }

  return (
    <WmsProvider>
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans">
        <Navbar currentUser={auth.user} onLogout={handleLogout} />
        <MainContent />

        <footer className="border-t border-slate-200 bg-white py-3 px-6 mt-auto text-xs text-slate-500">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
            <span>SmartPick WMS</span>
            <span className="text-slate-400">FastAPI · SQLite · OpenCV</span>
          </div>
        </footer>
      </div>
    </WmsProvider>
  );
}

export default App;
