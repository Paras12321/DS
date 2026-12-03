export const BACKEND_ORIGIN = 'http://localhost:8000';
const API_BASE = `${BACKEND_ORIGIN}/api/v1`;
const WS_BASE = 'ws://localhost:8000/ws/updates';

const CATEGORY_INDEX = {
  EMPTY: 0,
  VERY_LOW: 1,
  LOW: 2,
  MEDIUM: 3,
  HIGH: 4,
};

const computeDelta = (expectedCat, observedCat) => {
  if (!expectedCat || !observedCat || expectedCat === 'UNCERTAIN' || observedCat === 'UNCERTAIN') {
    return 0;
  }
  const e = CATEGORY_INDEX[expectedCat];
  const o = CATEGORY_INDEX[observedCat];
  if (e === undefined || o === undefined) return 0;
  return Math.abs(e - o);
};

export const normalizeCell = (c) => {
  const expectedCategory = c.expected_category || c.expectedCategory;
  const observedCategory = c.last_observed_category || c.observedCategory;
  return {
    id: c.cell_id || c.id,
    row: (c.cell_id || c.id || 'A')[0],
    col: parseInt((c.cell_id || c.id || 'A1')[1], 10) || 1,
    productName: c.product_name || c.productName,
    sku: c.sku,
    quantity: c.recorded_quantity !== undefined ? c.recorded_quantity : c.quantity,
    expectedCategory,
    observedCategory,
    discrepancyDelta:
      c.discrepancyDelta !== undefined
        ? c.discrepancyDelta
        : computeDelta(expectedCategory, observedCategory),
    status: c.verification_status || c.status,
    vuiScore: c.current_vui !== undefined ? c.current_vui : c.vuiScore,
    lastVerifiedTimestamp: c.last_verified_at || c.lastVerifiedTimestamp,
    lastVerifiedMinutesAgo: c.last_verified_at
      ? Math.max(0, Math.round((Date.now() - new Date(c.last_verified_at).getTime()) / 60000))
      : (c.lastVerifiedMinutesAgo || 0),
    queueReason: c.queue_reason !== undefined ? c.queue_reason : c.queueReason,
    coordinates: { x: c.x_mm || 150, y: c.y_mm || 150 },
  };
};

/**
 * Computes average brightness (0-255) and Laplacian variance blur score
 * on a hidden HTML5 canvas before uploading an image file.
 */
export const computeImageQualityMetrics = (file) => {
  const defaults = { blurMetric: 125.0, brightnessMetric: 140.0 };
  if (typeof document === 'undefined' || !file) {
    return Promise.resolve(defaults);
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
        const w = Math.max(16, Math.round((img.width || maxDim) * scale));
        const h = Math.max(16, Math.round((img.height || maxDim) * scale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(defaults);
          return;
        }

        ctx.drawImage(img, 0, 0, w, h);
        const { data } = ctx.getImageData(0, 0, w, h);
        const gray = new Float32Array(w * h);
        let sumLuma = 0;

        for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
          const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          gray[p] = luma;
          sumLuma += luma;
        }

        const brightnessMetric = Number((sumLuma / (w * h)).toFixed(1));

        // 2D discrete Laplacian variance (center*4 - N - S - E - W)
        let lapSum = 0;
        let lapSqSum = 0;
        let count = 0;
        for (let y = 1; y < h - 1; y += 1) {
          const rowOffset = y * w;
          for (let x = 1; x < w - 1; x += 1) {
            const idx = rowOffset + x;
            const lap =
              4 * gray[idx] -
              gray[idx - 1] -
              gray[idx + 1] -
              gray[idx - w] -
              gray[idx + w];
            lapSum += lap;
            lapSqSum += lap * lap;
            count += 1;
          }
        }

        const meanLap = count > 0 ? lapSum / count : 0;
        const variance = count > 0 ? Math.max(0, lapSqSum / count - meanLap * meanLap) : 125.0;
        const blurMetric = Number(variance.toFixed(1));

        URL.revokeObjectURL(url);
        resolve({ blurMetric, brightnessMetric });
      } catch (e) {
        URL.revokeObjectURL(url);
        resolve(defaults);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(defaults);
    };

    img.src = url;
  });
};

export const normalizeTransaction = (t) => ({
  id: t.transaction_id ? `TX-2026-${String(t.transaction_id).padStart(4, '0')}` : (t.id || 'TX-0000'),
  cellId: t.cell_id || t.cellId,
  sku: t.sku,
  type: t.transaction_type || t.type,
  quantity: t.quantity,
  recordedBalanceAfter: t.recorded_balance_after !== undefined ? t.recorded_balance_after : t.recordedBalanceAfter,
  calculatedVui: t.vui_generated !== undefined ? t.vui_generated : t.calculatedVui,
  queueImpact: t.queue_impact || t.queueImpact,
  operator: t.operator || 'Station Operator',
  notes: t.notes || '',
  timestamp: t.created_at || t.timestamp || new Date().toISOString(),
});

export const normalizeQueueItem = (q) => ({
  id: String(q.queue_id || q.id || q.cell_id),
  queueId: q.queue_id || q.id,
  cellId: q.cell_id || q.cellId,
  sku: q.sku || '',
  productName: q.product_name || q.productName || `Cell ${q.cell_id || q.cellId}`,
  triggerReason: q.trigger_reason || q.triggerReason,
  vuiScore: q.vui_score !== undefined ? q.vui_score : q.vuiScore,
  status: q.status || 'QUEUED',
  queuedAt: q.enqueued_at || q.queuedAt || new Date().toISOString(),
  urgencyLevel: (q.vui_score || q.vuiScore || 0) >= 0.8 ? 'CRITICAL' : 'HIGH',
});

export const normalizeAuditLog = (a) => ({
  id: a.verification_id ? `AUD-2026-${String(a.verification_id).padStart(4, '0')}` : (a.id || 'AUD-0000'),
  cellId: a.cell_id || a.cellId,
  sku: a.sku,
  productName: a.product_name || a.productName,
  imageQuality: {
    laplacianBlur: a.blur_metric !== undefined ? a.blur_metric : (a.imageQuality?.laplacianBlur || 135.0),
    laplacianPass: (a.blur_metric !== undefined ? a.blur_metric : (a.imageQuality?.laplacianBlur || 135.0)) >= 85.0,
    brightness: a.brightness_metric !== undefined ? Math.round(a.brightness_metric) : (a.imageQuality?.brightness || 140),
    brightnessPass: true,
  },
  retries: a.retry_count !== undefined ? a.retry_count : (a.retries || 0),
  maxRetries: 3,
  expectedCategory: a.expected_category || a.expectedCategory,
  observedCategory: a.observed_category || a.observedCategory,
  discrepancySeverity: a.discrepancy_severity !== undefined ? a.discrepancy_severity : (a.discrepancySeverity || 0),
  decisionOutcome: a.decision_outcome || a.decisionOutcome,
  imagePath: a.image_path || a.imagePath || null,
  notes: a.notes || '',
  timestamp: a.created_at || a.timestamp || new Date().toISOString(),
});

export const wmsApi = {
  async getRackStatus() {
    const res = await fetch(`${API_BASE}/rack/status`);
    if (!res.ok) throw new Error(`Failed to fetch rack status: ${res.statusText}`);
    return res.json();
  },

  async createTransaction({ cellId, type, quantity, operator, notes }) {
    const res = await fetch(`${API_BASE}/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cell_id: cellId,
        transaction_type: type,
        quantity,
        operator,
        notes,
      }),
    });
    if (!res.ok) throw new Error(`Transaction failed: ${res.statusText}`);
    return res.json();
  },

  async scanCell(cellId, simulate = true) {
    const res = await fetch(`${API_BASE}/gantry/scan/${cellId}?simulate=${simulate}`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error(`Scan failed: ${res.statusText}`);
    return res.json();
  },

  async uploadCellFrame(cellId, file, metrics = {}) {
    const computed =
      metrics.blurMetric !== undefined && metrics.brightnessMetric !== undefined
        ? metrics
        : await computeImageQualityMetrics(file);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('blur_metric', String(computed.blurMetric ?? 125.0));
    formData.append('brightness_metric', String(computed.brightnessMetric ?? 140.0));
    formData.append('retry_count', String(metrics.retryCount ?? 0));

    const res = await fetch(`${API_BASE}/upload-frame/${cellId}`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) throw new Error(`Photo upload failed: ${res.statusText}`);
    return res.json();
  },

  async uploadCellBaseline(cellId, file) {
    const formData = new FormData();
    if (file) {
      formData.append('file', file);
    }
    const res = await fetch(`${API_BASE}/cells/${cellId}/capture-baseline`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) throw new Error(`Baseline upload failed: ${res.statusText}`);
    return res.json();
  },

  async auditAll() {
    const res = await fetch(`${API_BASE}/gantry/audit-all`, { method: 'POST' });
    if (!res.ok) throw new Error(`Audit all failed: ${res.statusText}`);
    return res.json();
  },

  async homeGantry() {
    const res = await fetch(`${API_BASE}/gantry/home`, { method: 'POST' });
    if (!res.ok) throw new Error(`Home failed: ${res.statusText}`);
    return res.json();
  },

  async prioritizeQueue(identifier) {
    const res = await fetch(`${API_BASE}/queue/${identifier}/prioritize`, { method: 'POST' });
    if (!res.ok) throw new Error(`Prioritize failed: ${res.statusText}`);
    return res.json();
  },

  async deleteQueueItem(identifier) {
    const res = await fetch(`${API_BASE}/queue/${identifier}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(`Delete failed: ${res.statusText}`);
    return res.json();
  },

  async simulateNextScan() {
    const res = await fetch(`${API_BASE}/queue/simulate-next`, { method: 'POST' });
    if (!res.ok) throw new Error(`Simulate next scan failed: ${res.statusText}`);
    return res.json();
  },

  async getSettings() {
    const res = await fetch(`${API_BASE}/settings`);
    if (!res.ok) throw new Error(`Settings fetch failed: ${res.statusText}`);
    return res.json();
  },

  async updateSettings(settings) {
    const res = await fetch(`${API_BASE}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    if (!res.ok) throw new Error(`Settings update failed: ${res.statusText}`);
    return res.json();
  },

  async resetDemo() {
    const res = await fetch(`${API_BASE}/reset-demo`, { method: 'POST' });
    if (!res.ok) throw new Error(`Reset demo failed: ${res.statusText}`);
    return res.json();
  },

  async login({ username, password }) {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail || 'Login failed');
    return data;
  },

  async signup({ username, password, role = 'Operator' }) {
    const res = await fetch(`${API_BASE}/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, role }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail || 'Signup failed');
    return data;
  },

  async logout(token) {
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    } catch {
      // Ignore network errors on logout
    }
  },

  connectWebSocket(onMessage, onOpen, onClose) {
    let ws = null;
    let reconnectTimer = null;

    const connect = () => {
      try {
        ws = new WebSocket(WS_BASE);

        ws.onopen = () => {
          if (onOpen) onOpen();
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (onMessage) onMessage(data);
          } catch (e) {
            console.error('Error parsing WS message:', e);
          }
        };

        ws.onclose = () => {
          if (onClose) onClose();
          reconnectTimer = setTimeout(connect, 3000);
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch (e) {
        reconnectTimer = setTimeout(connect, 3000);
      }
    };

    connect();

    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  },
};
