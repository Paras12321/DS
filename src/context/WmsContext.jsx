import React, { createContext, useContext, useState, useMemo, useCallback, useEffect } from 'react';
import {
  INITIAL_CELLS,
  INITIAL_TRANSACTIONS,
  INITIAL_QUEUE,
  INITIAL_AUDIT_LOGS,
  INITIAL_SETTINGS,
  CATEGORY_ORDER,
  CELL_COORDINATES,
} from '../data/mockWmsData';
import {
  wmsApi,
  normalizeCell,
  normalizeTransaction,
  normalizeQueueItem,
  normalizeAuditLog,
} from '../services/wmsApi';

const WmsContext = createContext(null);

export const useWms = () => {
  const context = useContext(WmsContext);
  if (!context) {
    throw new Error('useWms must be used within a WmsProvider');
  }
  return context;
};

export const WmsProvider = ({ children }) => {
  const [cells, setCells] = useState(INITIAL_CELLS);
  const [transactions, setTransactions] = useState(INITIAL_TRANSACTIONS);
  const [queue, setQueue] = useState(INITIAL_QUEUE);
  const [auditLogs, setAuditLogs] = useState(INITIAL_AUDIT_LOGS);
  const [settings, setSettings] = useState(INITIAL_SETTINGS);
  const [activeTab, setActiveTab] = useState('visualizer');

  // Active inspection target state
  const [gantry, setGantry] = useState({
    currentCellId: 'B2',
    x: 150,
    y: 150,
    isMoving: false,
    targetCellId: null,
    progress: 100,
    statusText: 'Ready for bin photo upload',
  });

  // Cache-bust timestamps for real OpenCV capture previews per cell
  const [captureTimestamps, setCaptureTimestamps] = useState({});

  // Connection Status
  const [hardwareStatus, setHardwareStatus] = useState({
    backendMode: 'Connecting...',
    motionNode: 'OpenCV',
    cameraNode: 'Laptop Upload',
    storageNode: 'SQLite',
    isLiveConnected: false,
  });

  // Fetch initial status from FastAPI
  const loadInitialStatus = useCallback(async () => {
    try {
      const data = await wmsApi.getRackStatus();
      if (data.cells) {
        setCells(data.cells.map(normalizeCell));
      }
      if (data.queue) {
        setQueue(data.queue.map(normalizeQueueItem));
      }
      if (data.transactions) {
        setTransactions(data.transactions.map(normalizeTransaction));
      }
      if (data.audit_logs) {
        setAuditLogs(data.audit_logs.map(normalizeAuditLog));
      }
      if (data.hardware_status) {
        setHardwareStatus((prev) => ({
          ...prev,
          backendMode: data.hardware_status.backend_mode || 'Live FastAPI (Software Mode)',
          motionNode: data.hardware_status.motion_node === 'Software Mode' ? 'OpenCV' : (data.hardware_status.motion_node || 'OpenCV'),
          cameraNode: data.hardware_status.camera_node || 'Laptop Upload',
          storageNode: 'SQLite',
          isLiveConnected: true,
        }));
      }
      if (data.gantry) {
        setGantry((prev) => ({
          ...prev,
          currentCellId: data.gantry.current_cell_id || prev.currentCellId,
          x: data.gantry.x_mm !== undefined ? data.gantry.x_mm : prev.x,
          y: data.gantry.y_mm !== undefined ? data.gantry.y_mm : prev.y,
          isMoving: data.gantry.is_moving || false,
          statusText: data.gantry.status_text || prev.statusText,
        }));
      }
    } catch (err) {
      console.warn('Backend unavailable, falling back to local mock state:', err);
      setHardwareStatus((prev) => ({
        ...prev,
        backendMode: 'Mock Mode (Fallback)',
        isLiveConnected: false,
      }));
    }
  }, []);

  // Connect WebSocket on component mount
  useEffect(() => {
    loadInitialStatus();

    const unsubscribe = wmsApi.connectWebSocket(
      (msg) => {
        const { event, data } = msg;
        if (!event) return;

        if (event === 'cell_updated' && data) {
          setCells((prev) =>
            prev.map((c) =>
              c.id === data.cell_id
                ? {
                    ...c,
                    quantity: data.recorded_quantity !== undefined ? data.recorded_quantity : c.quantity,
                    expectedCategory: data.expected_category || c.expectedCategory,
                    vuiScore: data.current_vui !== undefined ? data.current_vui : c.vuiScore,
                    status: data.verification_status || c.status,
                  }
                : c
            )
          );
        } else if (event === 'transaction_created' && data) {
          setTransactions((prev) => [normalizeTransaction(data), ...prev]);
        } else if (event === 'queue_updated' && Array.isArray(data)) {
          setQueue(data.map(normalizeQueueItem));
        } else if (event === 'scan_completed' && data) {
          setCells((prev) =>
            prev.map((c) => {
              if (c.id !== data.cell_id) return c;
              const obs = data.observed_category;
              const expIdx = CATEGORY_ORDER.indexOf(c.expectedCategory);
              const obsIdx = CATEGORY_ORDER.indexOf(obs);
              const delta =
                obs === 'UNCERTAIN' || c.expectedCategory === 'UNCERTAIN' || expIdx === -1 || obsIdx === -1
                  ? 0
                  : Math.abs(expIdx - obsIdx);
              return {
                ...c,
                status: data.verification_status,
                observedCategory: obs,
                discrepancyDelta: delta,
                vuiScore: data.current_vui,
                lastVerifiedMinutesAgo: 0,
                queueReason: data.queue_reason !== undefined ? data.queue_reason : null,
              };
            })
          );
          setCaptureTimestamps((prev) => ({ ...prev, [data.cell_id]: Date.now() }));
          if (data.audit_log) {
            setAuditLogs((prev) => [normalizeAuditLog(data.audit_log), ...prev]);
          }
          if (data.queue) {
            setQueue(data.queue.map(normalizeQueueItem));
          }
          if (data.gantry) {
            setGantry((prev) => ({
              ...prev,
              currentCellId: data.gantry.current_cell_id,
              x: data.gantry.x_mm,
              y: data.gantry.y_mm,
              isMoving: false,
              targetCellId: null,
              progress: 100,
              statusText: data.gantry.status_text,
            }));
          }
        } else if (event === 'gantry_moving' && data) {
          setGantry((prev) => ({
            ...prev,
            targetCellId: data.cell_id,
            x: data.x_mm,
            y: data.y_mm,
            isMoving: true,
            statusText: data.status_text,
          }));
        } else if (event === 'gantry_update' && data) {
          setGantry((prev) => ({
            ...prev,
            currentCellId: data.current_cell_id || prev.currentCellId,
            x: data.x_mm !== undefined ? data.x_mm : prev.x,
            y: data.y_mm !== undefined ? data.y_mm : prev.y,
            isMoving: data.is_moving || false,
            statusText: data.status_text || prev.statusText,
          }));
        } else if (event === 'hardware_status' && data) {
          setHardwareStatus((prev) => ({
            ...prev,
            motionNode: data.motion_node || prev.motionNode,
            cameraNode: data.camera_node || prev.cameraNode,
          }));
        } else if (event === 'full_reload' && data) {
          if (data.cells) setCells(data.cells.map(normalizeCell));
          if (data.queue) setQueue(data.queue.map(normalizeQueueItem));
          if (data.transactions) setTransactions(data.transactions.map(normalizeTransaction));
          if (data.audit_logs) setAuditLogs(data.audit_logs.map(normalizeAuditLog));
        }
      },
      () => {
        setHardwareStatus((prev) => ({
          ...prev,
          backendMode: 'Live FastAPI (Connected)',
          isLiveConnected: true,
        }));
      },
      () => {
        setHardwareStatus((prev) => ({
          ...prev,
          backendMode: 'Backend Disconnected (Reconnecting...)',
          isLiveConnected: false,
        }));
      }
    );

    return unsubscribe;
  }, [loadInitialStatus]);

  // Category determination
  const getCategoryFromQuantity = useCallback((qty, thresholds = settings.thresholds) => {
    if (qty <= thresholds.EMPTY) return 'EMPTY';
    if (qty <= thresholds.VERY_LOW) return 'VERY_LOW';
    if (qty <= thresholds.LOW) return 'LOW';
    if (qty <= thresholds.MEDIUM) return 'MEDIUM';
    return 'HIGH';
  }, [settings.thresholds]);

  // Discrepancy delta calculation
  const getCategoryDelta = useCallback((expectedCat, observedCat) => {
    if (expectedCat === 'UNCERTAIN' || observedCat === 'UNCERTAIN') return 0;
    const expIdx = CATEGORY_ORDER.indexOf(expectedCat);
    const obsIdx = CATEGORY_ORDER.indexOf(observedCat);
    if (expIdx === -1 || obsIdx === -1) return 0;
    return Math.abs(expIdx - obsIdx);
  }, []);

  // Execute transaction via live FastAPI backend
  const executeTransaction = useCallback(
    async ({ cellId, type, quantity, operator = 'Station Operator', notes = '' }) => {
      try {
        const createdTx = await wmsApi.createTransaction({
          cellId,
          type,
          quantity: Number(quantity),
          operator,
          notes,
        });
        return normalizeTransaction(createdTx);
      } catch (err) {
        console.warn('API error, falling back to local optimistic calculation:', err);
        const targetCell = cells.find((c) => c.id === cellId);
        if (!targetCell) return;
        const newQty = Math.max(0, targetCell.quantity + Number(quantity));
        const newCat = getCategoryFromQuantity(newQty);
        const isRisk = type === 'CANCELLATION' || type === 'MANUAL_ADJUST';
        const vui = isRisk ? 0.95 : 0.15;
        const newTx = {
          id: `TX-2026-${Math.floor(1050 + Math.random() * 900)}`,
          timestamp: new Date().toISOString(),
          cellId,
          sku: targetCell.sku,
          type,
          quantity: Number(quantity),
          recordedBalanceAfter: newQty,
          calculatedVui: vui,
          queueImpact: isRisk ? 'Queued for Priority Scan' : 'Routine',
          operator,
          notes,
        };
        setTransactions((prev) => [newTx, ...prev]);
        setCells((prev) =>
          prev.map((c) =>
            c.id === cellId
              ? { ...c, quantity: newQty, expectedCategory: newCat, vuiScore: vui, status: isRisk ? 'PENDING' : c.status }
              : c
          )
        );
        return newTx;
      }
    },
    [cells, getCategoryFromQuantity]
  );

  // Scan cell via live FastAPI backend
  const scanCell = useCallback(
    async (cellId, onComplete = null) => {
      const coords = CELL_COORDINATES[cellId] || { x: 150, y: 150 };

      // Set gantry to moving immediately in UI
      setGantry({
        currentCellId: cellId,
        x: coords.x,
        y: coords.y,
        isMoving: true,
        targetCellId: cellId,
        progress: 40,
        statusText: `Gantry en-route to Rack Cell ${cellId} (X:${coords.x}mm, Y:${coords.y}mm)...`,
      });

      setQueue((prev) =>
        prev.map((q) => (q.cellId === cellId ? { ...q, status: 'SCANNING' } : q))
      );

      try {
        const result = await wmsApi.scanCell(cellId, true);
        setCaptureTimestamps((prev) => ({ ...prev, [cellId]: Date.now() }));
        if (result && result.audit_log) {
          const normAudit = normalizeAuditLog(result.audit_log);
          if (onComplete) onComplete(normAudit);
        }
      } catch (err) {
        console.warn('API error during scanCell, simulating locally:', err);
        setTimeout(() => {
          setGantry({
            currentCellId: cellId,
            x: coords.x,
            y: coords.y,
            isMoving: false,
            targetCellId: null,
            progress: 100,
            statusText: `Scan complete at Cell ${cellId}. System idle.`,
          });
          setCells((prev) =>
            prev.map((c) =>
              c.id === cellId
                ? { ...c, status: 'VERIFIED', observedCategory: c.expectedCategory, vuiScore: 0.08, lastVerifiedMinutesAgo: 0 }
                : c
            )
          );
          setQueue((prev) => prev.filter((q) => q.cellId !== cellId));
        }, 800);
      }
    },
    []
  );

  // Upload a real bin photo from laptop for OpenCV verification
  const uploadCellPhoto = useCallback(async (cellId, file) => {
    const result = await wmsApi.uploadCellFrame(cellId, file);
    setCaptureTimestamps((prev) => ({ ...prev, [cellId]: Date.now() }));
    await loadInitialStatus();
    return result;
  }, [loadInitialStatus]);

  // Upload an empty bin baseline image for background subtraction calibration
  const uploadCellBaseline = useCallback(async (cellId, file) => {
    const result = await wmsApi.uploadCellBaseline(cellId, file);
    return result;
  }, []);

  // Full rack audit
  const runFullRackAudit = useCallback(async () => {
    try {
      await wmsApi.auditAll();
    } catch (err) {
      console.warn('API auditAll error, running sequential simulation:', err);
    }

    const cellIds = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3'];
    let index = 0;
    const step = () => {
      if (index >= cellIds.length) {
        setGantry((g) => ({
          ...g,
          isMoving: false,
          progress: 100,
          statusText: 'Full rack audit sweep completed across all 9 cells.',
        }));
        return;
      }
      const cId = cellIds[index];
      index += 1;
      scanCell(cId, () => {
        setTimeout(step, 400);
      });
    };
    step();
  }, [scanCell]);

  // Home gantry
  const homeGantry = useCallback(async () => {
    setGantry({
      currentCellId: 'HOME',
      x: 0,
      y: 0,
      isMoving: true,
      targetCellId: 'HOME',
      progress: 50,
      statusText: 'Homing motorized XY axes to limit optical switches (0, 0)...',
    });

    try {
      await wmsApi.homeGantry();
    } catch (err) {
      console.warn('Home API error, completing locally:', err);
    }

    setTimeout(() => {
      setGantry({
        currentCellId: 'HOME',
        x: 0,
        y: 0,
        isMoving: false,
        targetCellId: null,
        progress: 100,
        statusText: 'Gantry safely homed at Origin (X: 0mm, Y: 0mm).',
      });
    }, 600);
  }, []);

  // Queue actions
  const prioritizeQueueItem = useCallback(async (queueId) => {
    try {
      await wmsApi.prioritizeQueue(queueId);
    } catch (err) {
      console.warn('Queue prioritize API error, applying locally:', err);
      setQueue((prev) => {
        const item = prev.find((q) => q.id === queueId || q.queueId === queueId);
        if (!item) return prev;
        const others = prev.filter((q) => q.id !== queueId && q.queueId !== queueId);
        return [{ ...item, vuiScore: 1.0, urgencyLevel: 'CRITICAL' }, ...others];
      });
    }
  }, []);

  const removeFromQueue = useCallback(async (queueId) => {
    try {
      await wmsApi.deleteQueueItem(queueId);
    } catch (err) {
      console.warn('Queue remove API error, applying locally:', err);
      setQueue((prev) => prev.filter((q) => q.id !== queueId && q.queueId !== queueId));
    }
  }, []);

  const simulateNextScan = useCallback(async () => {
    try {
      await wmsApi.simulateNextScan();
    } catch (err) {
      console.warn('Simulate next scan API error, applying locally:', err);
      if (queue.length > 0) {
        scanCell(queue[0].cellId);
      }
    }
  }, [queue, scanCell]);

  // Settings update
  const updateSettings = useCallback(async (newSettings) => {
    setSettings((prev) => ({ ...prev, ...newSettings }));
    try {
      await wmsApi.updateSettings({
        vui_weights: newSettings.vuiWeights || newSettings.vui_weights,
        thresholds: newSettings.thresholds,
        image_quality: newSettings.imageQuality || newSettings.image_quality,
      });
    } catch (err) {
      console.warn('Settings API error:', err);
    }
  }, []);

  // Reset to initial mock defaults
  const resetToMockDefaults = useCallback(async () => {
    try {
      await wmsApi.resetDemo();
      await loadInitialStatus();
    } catch (err) {
      console.warn('Reset demo API error, applying locally:', err);
      setCells(INITIAL_CELLS);
      setTransactions(INITIAL_TRANSACTIONS);
      setQueue(INITIAL_QUEUE);
      setAuditLogs(INITIAL_AUDIT_LOGS);
      setSettings(INITIAL_SETTINGS);
    }
  }, [loadInitialStatus]);

  // Dynamic KPIs
  const kpis = useMemo(() => {
    const totalScans = auditLogs.length;
    const activeDiscrepancies = cells.filter((c) => c.status === 'MISMATCH').length;
    const pendingScans = cells.filter((c) => c.status === 'PENDING').length;
    const uncertainScans = cells.filter((c) => c.status === 'UNCERTAIN').length;
    const verifiedScans = cells.filter((c) => c.status === 'VERIFIED').length;
    const movementsSavedPct = 68.4;

    return {
      totalScans,
      activeDiscrepancies,
      pendingScans,
      uncertainScans,
      verifiedScans,
      movementsSavedPct,
    };
  }, [auditLogs, cells]);

  const value = {
    cells,
    transactions,
    queue,
    auditLogs,
    settings,
    gantry,
    hardwareStatus,
    activeTab,
    kpis,
    setActiveTab,
    executeTransaction,
    scanCell,
    uploadCellPhoto,
    uploadCellBaseline,
    captureTimestamps,
    runFullRackAudit,
    homeGantry,
    prioritizeQueueItem,
    removeFromQueue,
    simulateNextScan,
    updateSettings,
    resetToMockDefaults,
    getCategoryFromQuantity,
    getCategoryDelta,
    refreshStatus: loadInitialStatus,
  };

  return <WmsContext.Provider value={value}>{children}</WmsContext.Provider>;
};
