# SmartPick WMS

A self-verifying warehouse storage rack prototype built with React, FastAPI, SQLite, and OpenCV.

## Project Structure

```
.
├── backend/
│   ├── main.py                  # FastAPI routes, WebSocket updates, static image mounts
│   ├── database.py              # SQLite schema & initial seed data (wms_local.db)
│   ├── models.py                # Pydantic request/response schemas
│   ├── requirements.txt         # Python dependencies
│   ├── services/
│   │   ├── auth.py              # Salted SHA-256 password hashing & verification
│   │   ├── vui_engine.py        # Verification Urgency Index (VUI) scoring
│   │   └── queue_manager.py     # Priority queue ordering & deduplication
│   └── vision/
│       └── detector.py          # OpenCV ROI occupancy & baseline differencing
├── src/
│   ├── App.jsx                  # Auth gate & main dashboard layout
│   ├── context/WmsContext.jsx   # App state + WebSocket live sync
│   ├── services/wmsApi.js       # REST/WebSocket client & canvas image metrics
│   ├── data/mockWmsData.js      # Offline fallback state
│   ├── components/              # Reusable UI cards, badges, modal, navbar
│   └── pages/                   # Rack, Transactions, Queue, Audit Log, Settings, Auth
└── sample_bin_images/           # Sample top-down bin images for testing uploads
```

## Running Locally

### 1. Backend (FastAPI + SQLite)

```bash
./backend/venv/bin/uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

### 2. Frontend (React + Vite)

```bash
npm install
npm run dev -- --host
```

Open `http://localhost:3000` in your browser. Default login: `admin` / `admin123` (or create a new account on the Sign Up tab).
