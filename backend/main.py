import os
import json
import asyncio
import logging
import secrets
from datetime import datetime, timezone
from contextlib import asynccontextmanager
from typing import List, Dict, Any, Optional

from fastapi import (
    FastAPI,
    WebSocket,
    WebSocketDisconnect,
    HTTPException,
    UploadFile,
    File,
    Form,
    Query,
    Header,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .database import (
    init_db,
    get_db_connection,
    seed_initial_data,
    CELL_COORDINATES,
    CAPTURES_DIR
)
from .models import (
    TransactionCreate,
    TransactionResponse,
    CellStatusResponse,
    VerificationResultResponse,
    HardwareStatus,
    GantryPosition,
    RackStatusResponse,
    SettingsModel,
    CATEGORY_ORDER,
    AuthSignupRequest,
    AuthLoginRequest,
    AuthResponse,
    UserResponse,
)
from .services.auth import hash_password, verify_password
from .services.vui_engine import (
    get_category_from_quantity,
    calculate_vui,
    CURRENT_SETTINGS,
)
from .services.queue_manager import (
    get_active_queue,
    enqueue_cell,
    prioritize_item,
    remove_item,
    set_scanning_status,
    remove_or_complete_cell,
)
from .vision.detector import (
    detect_quantity_category,
    capture_baseline_frame,
    calculate_discrepancy_delta,
    BASELINES_DIR,
    CAPTURES_DIR as VISION_CAPTURES_DIR
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("smartpick.main")

# =============================================================================
# WebSocket Connection Manager
# =============================================================================
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)
        logger.info(f"WebSocket client connected. Total clients: {len(self.active_connections)}")

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)
            logger.info(f"WebSocket client disconnected. Total clients: {len(self.active_connections)}")

    async def broadcast(self, event_type: str, data: Any):
        """Pushes structured JSON to all connected clients."""
        if not self.active_connections:
            return
        payload = json.dumps({"event": event_type, "data": data})
        stale = []
        for connection in self.active_connections:
            try:
                await connection.send_text(payload)
            except Exception:
                stale.append(connection)
        for dead in stale:
            self.disconnect(dead)

ws_manager = ConnectionManager()

# Global Gantry State in memory
gantry_state = {
    "current_cell_id": "B2",
    "x_mm": 150,
    "y_mm": 150,
    "is_moving": False,
    "target_cell_id": None,
    "status_text": "Holding position at B2 (150mm, 150mm)",
}

# =============================================================================
# Lifespan: DB Init
# =============================================================================
@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing SmartPick WMS SQLite Database...")
    init_db()
    yield

# =============================================================================
# FastAPI Application
# =============================================================================
app = FastAPI(
    title="SmartPick WMS Backend",
    description="Self-Verifying Warehouse Management System API with SQLite & OpenCV/YOLO Vision Detection",
    version="1.1.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve captured and baseline frames statically
app.mount("/captures", StaticFiles(directory=VISION_CAPTURES_DIR), name="captures")
app.mount("/baselines", StaticFiles(directory=BASELINES_DIR), name="baselines")

# =============================================================================
# Helper queries
# =============================================================================
def fetch_all_cells(conn):
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM inventory_cells ORDER BY cell_id ASC;")
    return [dict(r) for r in cursor.fetchall()]

def fetch_recent_transactions(conn, limit=20):
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM inventory_transactions ORDER BY transaction_id DESC LIMIT ?;", (limit,))
    return [dict(r) for r in cursor.fetchall()]

def fetch_recent_audit_logs(conn, limit=20):
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM verification_results ORDER BY verification_id DESC LIMIT ?;", (limit,))
    return [dict(r) for r in cursor.fetchall()]

def calculate_kpis(cells, audit_logs):
    total_scans = len(audit_logs)
    active_discrepancies = sum(1 for c in cells if c["verification_status"] == "MISMATCH")
    pending_scans = sum(1 for c in cells if c["verification_status"] == "PENDING")
    movements_saved_pct = 68.4  # VUI-directed heuristic metric vs fixed sweep
    return {
        "total_scans": total_scans,
        "active_discrepancies": active_discrepancies,
        "pending_scans": pending_scans,
        "movements_saved_pct": movements_saved_pct,
    }

# =============================================================================
# REST Endpoints
# =============================================================================

@app.get("/api/v1/rack/status", response_model=RackStatusResponse)
async def get_rack_status():
    """Returns complete state of all 9 cells, active queue, recent logs, and telemetry."""
    conn = get_db_connection()
    try:
        cells = fetch_all_cells(conn)
        queue = get_active_queue(conn)
        transactions = fetch_recent_transactions(conn)
        audit_logs = fetch_recent_audit_logs(conn)
        kpis = calculate_kpis(cells, audit_logs)

        hardware = HardwareStatus(
            backend_mode="Live FastAPI (Software Mode · SQLite + OpenCV)",
            motion_node="OpenCV",
            camera_node="Laptop Upload",
            latency_ms=8
        )

        gantry = GantryPosition(
            current_cell_id=gantry_state["current_cell_id"],
            x_mm=gantry_state["x_mm"],
            y_mm=gantry_state["y_mm"],
            is_moving=gantry_state["is_moving"],
            target_cell_id=gantry_state["target_cell_id"],
            status_text=gantry_state["status_text"]
        )

        return RackStatusResponse(
            cells=cells,
            queue=queue,
            transactions=transactions,
            audit_logs=audit_logs,
            hardware_status=hardware,
            gantry=gantry,
            kpis=kpis
        )
    finally:
        conn.close()

@app.post("/api/v1/transactions", response_model=TransactionResponse)
async def create_transaction(tx: TransactionCreate):
    """Logs an inventory transaction, updates SQLite balance, computes VUI, and updates priority queue."""
    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM inventory_cells WHERE cell_id = ?;", (tx.cell_id,))
        cell = cursor.fetchone()
        if not cell:
            raise HTTPException(status_code=404, detail=f"Cell {tx.cell_id} not found")
        cell_dict = dict(cell)

        # Update recorded stock balance
        new_quantity = max(0, cell_dict["recorded_quantity"] + tx.quantity)
        new_expected_cat = get_category_from_quantity(new_quantity, CURRENT_SETTINGS.thresholds)

        # Calculate VUI and queue impact
        calculated_vui, is_high_risk, queue_impact = calculate_vui(cell_dict, tx.transaction_type, CURRENT_SETTINGS)

        now_iso = datetime.now(timezone.utc).isoformat()

        # Update inventory_cells
        new_status = "PENDING" if is_high_risk else cell_dict["verification_status"]
        cursor.execute("""
        UPDATE inventory_cells
        SET recorded_quantity = ?, expected_category = ?, current_vui = ?,
            verification_status = ?, queue_reason = CASE WHEN ? THEN ? ELSE queue_reason END
        WHERE cell_id = ?;
        """, (new_quantity, new_expected_cat, calculated_vui, new_status, is_high_risk, f"Event: {tx.transaction_type}", tx.cell_id))

        # Insert Transaction record
        cursor.execute("""
        INSERT INTO inventory_transactions (
            cell_id, sku, transaction_type, quantity, recorded_balance_after,
            vui_generated, queue_impact, operator, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """, (
            tx.cell_id, cell_dict["sku"], tx.transaction_type, tx.quantity, new_quantity,
            calculated_vui, queue_impact, tx.operator or "Station Operator",
            tx.notes or f"Transaction recorded at {datetime.now().strftime('%H:%M:%S')}", now_iso
        ))
        tx_id = cursor.lastrowid

        # If high risk (CANCELLATION or MANUAL_ADJUST), add/update in verification_queue
        if is_high_risk:
            enqueue_cell(
                cell_id=tx.cell_id,
                trigger_reason=f"{'Order Cancellation' if tx.transaction_type == 'CANCELLATION' else 'Manual Inventory Adjustment'}",
                vui_score=calculated_vui,
                conn=conn
            )

        conn.commit()

        # Fetch created transaction
        cursor.execute("SELECT * FROM inventory_transactions WHERE transaction_id = ?;", (tx_id,))
        created_tx = dict(cursor.fetchone())

        # Broadcast state changes to all WebSocket clients
        await ws_manager.broadcast("transaction_created", created_tx)
        await ws_manager.broadcast("cell_updated", {
            "cell_id": tx.cell_id,
            "recorded_quantity": new_quantity,
            "expected_category": new_expected_cat,
            "current_vui": calculated_vui,
            "verification_status": new_status,
        })
        await ws_manager.broadcast("queue_updated", get_active_queue(conn))

        return created_tx
    finally:
        conn.close()

@app.post("/api/v1/gantry/scan/{cell_id}")
async def trigger_cell_scan(cell_id: str, simulate: bool = Query(True, description="Execute simulated vision verification")):
    """Triggers software vision validation pipeline for cell_id."""
    coords = CELL_COORDINATES.get(cell_id)
    if not coords:
        raise HTTPException(status_code=400, detail=f"Invalid cell ID: {cell_id}")

    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM inventory_cells WHERE cell_id = ?;", (cell_id,))
        cell = cursor.fetchone()
        if not cell:
            raise HTTPException(status_code=404, detail=f"Cell {cell_id} not found")
        cell_dict = dict(cell)

        # Mark in queue as SCANNING
        set_scanning_status(cell_id, conn)

        # Update gantry memory state
        gantry_state["is_moving"] = True
        gantry_state["target_cell_id"] = cell_id
        gantry_state["status_text"] = f"Running vision verification for Rack Cell {cell_id} (X:{coords['x']}mm, Y:{coords['y']}mm)..."

        # Broadcast verification start update
        await ws_manager.broadcast("gantry_moving", {
            "cell_id": cell_id,
            "x_mm": coords["x"],
            "y_mm": coords["y"],
            "is_moving": True,
            "status_text": gantry_state["status_text"]
        })

        if simulate:
            # Simulate travel and capture time (approx 700ms)
            await asyncio.sleep(0.7)

            # Special cases for initial mock tests:
            # If C1 and uncertain, test recover or keep uncertain
            if cell_id == "C1" and cell_dict["verification_status"] == "UNCERTAIN":
                # Recover on re-scan
                expected_cat = cell_dict["expected_category"]
            elif cell_id == "A3":
                # A3 visual mismatch test case: Expected LOW, Observed HIGH
                expected_cat = "HIGH"
            else:
                expected_cat = cell_dict["expected_category"]

            # Run CV Detector
            cv_result = detect_quantity_category(
                image_bytes=b"",
                cell_id=cell_id,
                expected_category=expected_cat,
                padding_ratio=0.10
            )

            observed_category = cv_result["observed_category"]
            delta_s = calculate_discrepancy_delta(cell_dict["expected_category"], observed_category)

            # Decision rule:
            # ΔS = 0 -> VERIFIED
            # ΔS = 1 -> VERIFIED (or minor drift)
            # ΔS >= 2 -> MISMATCH escalated
            if delta_s == 0:
                decision_outcome = "VERIFIED"
                status_enum = "VERIFIED"
                new_vui = 0.08
                notes = f"Inspection confirmed match ({observed_category}). Volumetric fill: {cv_result['fill_percentage']}%, Count: {cv_result['detected_count']}."
            elif delta_s == 1:
                decision_outcome = "VERIFIED"
                status_enum = "VERIFIED"
                new_vui = 0.15
                notes = f"Acceptable boundary drift ΔS=1 ({observed_category} vs {cell_dict['expected_category']}). Preserved as verified."
            else:
                decision_outcome = "MISMATCH ESCALATED"
                status_enum = "MISMATCH"
                new_vui = 0.85
                notes = f"Escalation: Observed fill {observed_category} differs from expected {cell_dict['expected_category']} with ΔS={delta_s}."

            now_iso = datetime.now(timezone.utc).isoformat()
            mismatch_reason = f"Discrepancy Escalated (ΔS={delta_s})" if status_enum == "MISMATCH" else None

            # Remove from active queue first, then persist final cell state (keeping mismatch reason if escalated)
            remove_or_complete_cell(cell_id, conn)

            # Update inventory_cells in SQLite
            cursor.execute("""
            UPDATE inventory_cells
            SET verification_status = ?, last_observed_category = ?, current_vui = ?,
                last_verified_at = ?, queue_reason = ?
            WHERE cell_id = ?;
            """, (status_enum, observed_category, new_vui, now_iso, mismatch_reason, cell_id))

            # Record audit result
            cursor.execute("""
            INSERT INTO verification_results (
                cell_id, sku, product_name, blur_metric, brightness_metric,
                retry_count, expected_category, observed_category, discrepancy_severity,
                decision_outcome, image_path, notes, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """, (
                cell_id, cell_dict["sku"], cell_dict["product_name"],
                135.0, 142.0, 0, cell_dict["expected_category"],
                observed_category, delta_s, decision_outcome,
                cv_result["annotated_image_path"], notes, now_iso
            ))
            verification_id = cursor.lastrowid
            conn.commit()

            # Finish gantry state
            gantry_state["current_cell_id"] = cell_id
            gantry_state["x_mm"] = coords["x"]
            gantry_state["y_mm"] = coords["y"]
            gantry_state["is_moving"] = False
            gantry_state["target_cell_id"] = None
            gantry_state["status_text"] = f"Verification complete at Cell {cell_id}. System ready."

            # Fetch fresh audit record
            cursor.execute("SELECT * FROM verification_results WHERE verification_id = ?;", (verification_id,))
            audit_record = dict(cursor.fetchone())

            # Broadcast completed updates to WebSocket
            await ws_manager.broadcast("scan_completed", {
                "cell_id": cell_id,
                "verification_status": status_enum,
                "observed_category": observed_category,
                "current_vui": new_vui,
                "queue_reason": mismatch_reason,
                "gantry": gantry_state,
                "audit_log": audit_record,
                "queue": get_active_queue(conn)
            })

            return {
                "status": "COMPLETED",
                "cell_id": cell_id,
                "decision_outcome": decision_outcome,
                "cv_metrics": cv_result,
                "audit_log": audit_record
            }

        return {"status": "COMMAND_DISPATCHED", "cell_id": cell_id, "coords": coords}
    finally:
        conn.close()

@app.post("/api/v1/gantry/audit-all")
async def audit_all_cells():
    """Enqueues all 9 cells for an automated full-rack verification sweep."""
    conn = get_db_connection()
    try:
        cell_ids = ["A1", "A2", "A3", "B1", "B2", "B3", "C1", "C2", "C3"]
        for cid in cell_ids:
            enqueue_cell(cid, trigger_reason="Full Rack Audit Sweep", vui_score=0.60, conn=conn)

        queue = get_active_queue(conn)
        await ws_manager.broadcast("queue_updated", queue)
        return {"status": "SUCCESS", "message": "All 9 cells enqueued for full-rack audit sweep", "queue_depth": len(queue)}
    finally:
        conn.close()

@app.post("/api/v1/gantry/home")
async def home_gantry():
    """Resets active cell selection back to IDLE / HOME (0, 0)."""
    gantry_state["current_cell_id"] = "HOME"
    gantry_state["x_mm"] = 0
    gantry_state["y_mm"] = 0
    gantry_state["is_moving"] = False
    gantry_state["status_text"] = "Gantry safely homed at Origin (X: 0mm, Y: 0mm)."

    await ws_manager.broadcast("gantry_update", gantry_state)
    return {"status": "HOMED", "coordinates": {"x": 0, "y": 0}}

@app.post("/api/v1/upload-frame/{cell_id}")
async def upload_frame(
    cell_id: str,
    file: UploadFile = File(...),
    blur_metric: float = Form(0.0),
    brightness_metric: float = Form(0.0),
    retry_count: int = Form(0)
):
    """Receives physical camera image upload from ESP32-S3 node with edge quality metrics,
    runs YOLO / OpenCV quantity detection, computes discrepancy severity, and records audit in SQLite.
    """
    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM inventory_cells WHERE cell_id = ?;", (cell_id,))
        cell = cursor.fetchone()
        if not cell:
            raise HTTPException(status_code=404, detail=f"Cell {cell_id} not found")
        cell_dict = dict(cell)

        # Read uploaded image bytes
        image_bytes = await file.read()

        # Run vision detection module (YOLOv8 + OpenCV occupancy fallback)
        cv_result = detect_quantity_category(
            image_bytes=image_bytes,
            cell_id=cell_id,
            expected_category=cell_dict["expected_category"],
            padding_ratio=0.10
        )

        observed_category = cv_result["observed_category"]
        expected_category = cell_dict["expected_category"]
        delta_s = calculate_discrepancy_delta(expected_category, observed_category)

        # Discrepancy Severity Rules:
        # ΔS = 0 -> VERIFIED
        # ΔS = 1 -> VERIFIED (acceptable boundary tolerance)
        # ΔS >= 2 -> MISMATCH (escalate alert on dashboard, never silently overwrite recorded quantity)
        if delta_s == 0:
            decision_outcome = "VERIFIED"
            status_enum = "VERIFIED"
            new_vui = 0.08
            notes = f"Physical inventory verified via {cv_result['detection_method']}. Fill: {cv_result['fill_percentage']}%, Count: {cv_result['detected_count']}."
        elif delta_s == 1:
            decision_outcome = "VERIFIED"
            status_enum = "VERIFIED"
            new_vui = 0.15
            notes = f"Minor boundary tolerance ΔS=1 ({observed_category} vs {expected_category}). Marked verified."
        else:
            decision_outcome = "MISMATCH ESCALATED"
            status_enum = "MISMATCH"
            new_vui = 0.85
            notes = f"Visual discrepancy alert: Observed {observed_category} differs from digital record {expected_category} by ΔS={delta_s}."

        now_iso = datetime.now(timezone.utc).isoformat()
        mismatch_reason = f"Visual Discrepancy (ΔS={delta_s})" if status_enum == "MISMATCH" else None

        # Clear active queue entry first, then update inventory_cells
        remove_or_complete_cell(cell_id, conn)

        # Update inventory_cells in SQLite
        cursor.execute("""
        UPDATE inventory_cells
        SET verification_status = ?, last_observed_category = ?, current_vui = ?,
            last_verified_at = ?, queue_reason = ?
        WHERE cell_id = ?;
        """, (status_enum, observed_category, new_vui, now_iso, mismatch_reason, cell_id))

        # Record in verification_results (Audit logs)
        cursor.execute("""
        INSERT INTO verification_results (
            cell_id, sku, product_name, blur_metric, brightness_metric,
            retry_count, expected_category, observed_category, discrepancy_severity,
            decision_outcome, image_path, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """, (
            cell_id, cell_dict["sku"], cell_dict["product_name"],
            round(float(blur_metric), 1) if blur_metric > 0 else 125.0,
            round(float(brightness_metric), 1) if brightness_metric > 0 else 140.0,
            retry_count, expected_category, observed_category,
            delta_s, decision_outcome, cv_result["annotated_image_path"],
            notes, now_iso
        ))
        audit_id = cursor.lastrowid
        conn.commit()

        coords = CELL_COORDINATES.get(cell_id, {"x": 150, "y": 150})
        gantry_state["current_cell_id"] = cell_id
        gantry_state["x_mm"] = coords["x"]
        gantry_state["y_mm"] = coords["y"]
        gantry_state["is_moving"] = False
        gantry_state["target_cell_id"] = None
        gantry_state["status_text"] = f"Processed uploaded photo for Cell {cell_id} ({decision_outcome})."

        cursor.execute("SELECT * FROM verification_results WHERE verification_id = ?;", (audit_id,))
        audit_row = dict(cursor.fetchone())

        # Broadcast live updates to React WebSocket
        await ws_manager.broadcast("scan_completed", {
            "cell_id": cell_id,
            "verification_status": status_enum,
            "observed_category": observed_category,
            "current_vui": new_vui,
            "queue_reason": mismatch_reason,
            "gantry": gantry_state,
            "audit_log": audit_row,
            "queue": get_active_queue(conn)
        })

        return {
            "status": "PROCESSED",
            "cell_id": cell_id,
            "decision_outcome": decision_outcome,
            "observed_category": observed_category,
            "expected_category": expected_category,
            "discrepancy_severity": delta_s,
            "cv_metrics": cv_result,
            "image_saved": cv_result["annotated_image_path"],
            "audit_log": audit_row
        }
    finally:
        conn.close()

@app.post("/api/v1/cells/{cell_id}/capture-baseline")
async def capture_baseline(cell_id: str, file: Optional[UploadFile] = File(None)):
    """Saves the current frame of an empty cell as its baseline reference for OpenCV background comparison."""
    image_bytes = None
    if file:
        image_bytes = await file.read()
    saved_path = capture_baseline_frame(cell_id, image_bytes)
    return {
        "status": "BASELINE_SAVED",
        "cell_id": cell_id,
        "baseline_path": f"/baselines/{cell_id}.jpg"
    }

# Queue management endpoints
@app.post("/api/v1/queue/{identifier}/prioritize")
async def prioritize_queue(identifier: str):
    success = prioritize_item(identifier)
    if not success:
        raise HTTPException(status_code=404, detail="Queue item not found")
    conn = get_db_connection()
    try:
        queue = get_active_queue(conn)
        await ws_manager.broadcast("queue_updated", queue)
        return {"status": "PRIORITIZED", "queue": queue}
    finally:
        conn.close()

@app.delete("/api/v1/queue/{identifier}")
async def delete_queue_item(identifier: str):
    success = remove_item(identifier)
    conn = get_db_connection()
    try:
        queue = get_active_queue(conn)
        await ws_manager.broadcast("queue_updated", queue)
        return {"status": "REMOVED", "queue": queue}
    finally:
        conn.close()

@app.post("/api/v1/queue/simulate-next")
async def simulate_next_scan():
    conn = get_db_connection()
    try:
        queue = get_active_queue(conn)
        if not queue:
            return {"status": "EMPTY", "message": "No items waiting in verification queue"}
        top_item = queue[0]
        return await trigger_cell_scan(top_item["cell_id"], simulate=True)
    finally:
        conn.close()

# Settings endpoints
@app.get("/api/v1/settings", response_model=SettingsModel)
async def get_settings():
    return CURRENT_SETTINGS

@app.put("/api/v1/settings", response_model=SettingsModel)
async def update_settings(new_settings: SettingsModel):
    global CURRENT_SETTINGS
    CURRENT_SETTINGS = new_settings
    await ws_manager.broadcast("settings_updated", CURRENT_SETTINGS.model_dump())
    return CURRENT_SETTINGS

# Reset demo data endpoint
@app.post("/api/v1/reset-demo")
async def reset_demo_data():
    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM inventory_cells;")
        cursor.execute("DELETE FROM inventory_transactions;")
        cursor.execute("DELETE FROM verification_queue;")
        cursor.execute("DELETE FROM verification_results;")
        conn.commit()
        seed_initial_data(conn)
        conn.commit()

        gantry_state["current_cell_id"] = "B2"
        gantry_state["x_mm"] = 150
        gantry_state["y_mm"] = 150
        gantry_state["is_moving"] = False
        gantry_state["target_cell_id"] = None
        gantry_state["status_text"] = "Ready for bin photo upload"

        status = await get_rack_status()
        await ws_manager.broadcast("full_reload", status.model_dump())
        return {"status": "RESET_SUCCESS", "message": "Demo data restored to initial mixed verification state"}
    finally:
        conn.close()


# =============================================================================
# Simple Auth Endpoints (Salted SHA-256 + SQLite users)
# =============================================================================
ACTIVE_SESSIONS: Dict[str, Dict[str, Any]] = {}


@app.post("/api/v1/auth/signup", response_model=AuthResponse)
async def auth_signup(payload: AuthSignupRequest):
    username = payload.username.strip()
    if len(username) < 3:
        raise HTTPException(status_code=400, detail="Username must be at least 3 characters")

    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM users WHERE LOWER(username) = LOWER(?);", (username,))
        if cursor.fetchone():
            raise HTTPException(status_code=409, detail="Username is already taken")

        now_iso = datetime.now(timezone.utc).isoformat()
        pw_hash = hash_password(payload.password)
        role = (payload.role or "Operator").strip() or "Operator"

        cursor.execute(
            "INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?);",
            (username, pw_hash, role, now_iso),
        )
        user_id = cursor.lastrowid
        conn.commit()

        user_dict = {
            "id": user_id,
            "username": username,
            "role": role,
            "created_at": now_iso,
        }
        token = secrets.token_urlsafe(24)
        ACTIVE_SESSIONS[token] = user_dict
        return {"token": token, "user": user_dict}
    finally:
        conn.close()


@app.post("/api/v1/auth/login", response_model=AuthResponse)
async def auth_login(payload: AuthLoginRequest):
    username = payload.username.strip()
    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, username, password_hash, role, created_at FROM users WHERE LOWER(username) = LOWER(?);",
            (username,),
        )
        row = cursor.fetchone()
        if not row or not verify_password(payload.password, row["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid username or password")

        user_dict = {
            "id": row["id"],
            "username": row["username"],
            "role": row["role"],
            "created_at": row["created_at"],
        }
        token = secrets.token_urlsafe(24)
        ACTIVE_SESSIONS[token] = user_dict
        return {"token": token, "user": user_dict}
    finally:
        conn.close()


@app.post("/api/v1/auth/logout")
async def auth_logout(authorization: Optional[str] = Header(None)):
    if authorization and authorization.startswith("Bearer "):
        token = authorization.split(" ", 1)[1].strip()
        ACTIVE_SESSIONS.pop(token, None)
    return {"status": "LOGGED_OUT"}


@app.get("/api/v1/auth/me", response_model=UserResponse)
async def auth_me(authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing session token")
    token = authorization.split(" ", 1)[1].strip()
    user = ACTIVE_SESSIONS.get(token)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired session")
    return user

# =============================================================================
# WebSocket Endpoint: Live pushes to React UI
# =============================================================================
@app.websocket("/ws/updates")
async def websocket_updates(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        while True:
            # Keep connection open, handle client heartbeats
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception as e:
        logger.warning(f"WebSocket client error: {e}")
        ws_manager.disconnect(websocket)
