import sqlite3
import os
from datetime import datetime, timezone, timedelta
from .services.auth import hash_password

DB_PATH = os.path.join(os.path.dirname(__file__), "wms_local.db")
CAPTURES_DIR = os.path.join(os.path.dirname(__file__), "captures")
os.makedirs(CAPTURES_DIR, exist_ok=True)

CELL_COORDINATES = {
    "A1": {"x": 50, "y": 250},
    "A2": {"x": 150, "y": 250},
    "A3": {"x": 250, "y": 250},
    "B1": {"x": 50, "y": 150},
    "B2": {"x": 150, "y": 150},
    "B3": {"x": 250, "y": 150},
    "C1": {"x": 50, "y": 50},
    "C2": {"x": 150, "y": 50},
    "C3": {"x": 250, "y": 50},
}

def get_db_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db_connection()
    cursor = conn.cursor()

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS inventory_cells (
        cell_id TEXT PRIMARY KEY,
        product_name TEXT NOT NULL,
        sku TEXT NOT NULL,
        recorded_quantity INTEGER NOT NULL,
        expected_category TEXT NOT NULL,
        last_observed_category TEXT NOT NULL,
        verification_status TEXT NOT NULL,
        current_vui REAL NOT NULL,
        last_verified_at TEXT NOT NULL,
        queue_reason TEXT,
        x_mm INTEGER NOT NULL,
        y_mm INTEGER NOT NULL
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS inventory_transactions (
        transaction_id INTEGER PRIMARY KEY AUTOINCREMENT,
        cell_id TEXT NOT NULL,
        sku TEXT NOT NULL,
        transaction_type TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        recorded_balance_after INTEGER NOT NULL,
        vui_generated REAL NOT NULL,
        queue_impact TEXT NOT NULL,
        operator TEXT,
        notes TEXT,
        created_at TEXT NOT NULL
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS verification_queue (
        queue_id INTEGER PRIMARY KEY AUTOINCREMENT,
        cell_id TEXT UNIQUE NOT NULL,
        trigger_reason TEXT NOT NULL,
        vui_score REAL NOT NULL,
        status TEXT NOT NULL DEFAULT 'QUEUED',
        enqueued_at TEXT NOT NULL
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS verification_results (
        verification_id INTEGER PRIMARY KEY AUTOINCREMENT,
        cell_id TEXT NOT NULL,
        sku TEXT NOT NULL,
        product_name TEXT NOT NULL,
        blur_metric REAL NOT NULL,
        brightness_metric REAL NOT NULL,
        retry_count INTEGER NOT NULL,
        expected_category TEXT NOT NULL,
        observed_category TEXT NOT NULL,
        discrepancy_severity INTEGER NOT NULL,
        decision_outcome TEXT NOT NULL,
        image_path TEXT,
        notes TEXT,
        created_at TEXT NOT NULL
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS system_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'Operator',
        created_at TEXT NOT NULL
    );
    """)

    cursor.execute("SELECT COUNT(*) as count FROM inventory_cells;")
    row = cursor.fetchone()
    if row["count"] == 0:
        seed_initial_data(conn)

    cursor.execute("SELECT COUNT(*) as count FROM users;")
    user_row = cursor.fetchone()
    if user_row["count"] == 0:
        cursor.execute(
            "INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?);",
            ("admin", hash_password("admin123"), "Supervisor", datetime.now(timezone.utc).isoformat()),
        )

    conn.commit()
    conn.close()

def seed_initial_data(conn):
    """Populates realistic mixed mock data as specified:
    - 4-5 cells VERIFIED
    - A3 in MISMATCH (Expected LOW, Observed HIGH, Delta S = 2, VUI 0.85)
    - B2 in PENDING (High VUI 0.95 due to recent CANCELLATION)
    - C1 in UNCERTAIN (Failed blur/exposure check after 3/3 retries)
    """
    cursor = conn.cursor()
    now = datetime.now(timezone.utc)

    cells = [
        ("A1", "NEMA17 Stepper Motor", "MOT-NEMA17-42", 12, "MEDIUM", "MEDIUM", "VERIFIED", 0.12, (now - timedelta(minutes=14)).isoformat(), None, 50, 250),
        ("A2", "MG996R Metal Gear Servo", "SRV-MG996R-HD", 5, "LOW", "LOW", "VERIFIED", 0.18, (now - timedelta(minutes=22)).isoformat(), None, 150, 250),
        ("A3", "M3 Brass Standoff Kit (120pc)", "FST-M3-BRASS", 6, "LOW", "HIGH", "MISMATCH", 0.85, (now - timedelta(minutes=8)).isoformat(), "Visual Discrepancy Escalation (ΔS = 2)", 250, 250),
        ("B1", "ESP32-S3 Dev Board 16MB", "MCU-ESP32-S3-N16", 24, "HIGH", "HIGH", "VERIFIED", 0.08, (now - timedelta(minutes=35)).isoformat(), None, 50, 150),
        ("B2", "GT2 Timing Belt 6mm (5M Roll)", "BELT-GT2-6MM-5M", 3, "VERY_LOW", "LOW", "PENDING", 0.95, (now - timedelta(minutes=48)).isoformat(), "Cancellation Handling Event (Immediate Audit)", 150, 150),
        ("B3", "DRV8825 Stepper Driver Mod", "DRV-8825-CARRIER", 14, "MEDIUM", "MEDIUM", "VERIFIED", 0.15, (now - timedelta(minutes=19)).isoformat(), None, 250, 150),
        ("C1", "Optical Endstop Switches (5pk)", "SEN-OPT-ENDSTOP", 7, "LOW", "UNCERTAIN", "UNCERTAIN", 0.72, (now - timedelta(minutes=6)).isoformat(), "Image Degradation (Blur/Exposure Failed 3/3 Retries)", 50, 50),
        ("C2", "T8 Lead Screw 300mm + Nut", "ROD-T8-300-POM", 2, "VERY_LOW", "VERY_LOW", "VERIFIED", 0.22, (now - timedelta(minutes=40)).isoformat(), None, 150, 50),
        ("C3", "24V 350W MeanWell PSU", "PWR-LRS-350-24", 0, "EMPTY", "EMPTY", "VERIFIED", 0.05, (now - timedelta(minutes=55)).isoformat(), None, 250, 50),
    ]

    cursor.executemany("""
    INSERT INTO inventory_cells (
        cell_id, product_name, sku, recorded_quantity, expected_category,
        last_observed_category, verification_status, current_vui, last_verified_at,
        queue_reason, x_mm, y_mm
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    """, cells)

    queue_items = [
        ("B2", "Cancellation Handling Event (High Risk)", 0.95, "QUEUED", (now - timedelta(minutes=12)).isoformat()),
        ("A3", "Visual Mismatch Re-Verification (ΔS = 2)", 0.85, "QUEUED", (now - timedelta(minutes=25)).isoformat()),
        ("C1", "Sensor Readability Recovery (Blur/Exposure)", 0.72, "QUEUED", (now - timedelta(minutes=6)).isoformat()),
        ("C3", "Periodic Max Age Expired (> 3 hrs)", 0.38, "QUEUED", (now - timedelta(minutes=3)).isoformat()),
    ]
    cursor.executemany("""
    INSERT INTO verification_queue (cell_id, trigger_reason, vui_score, status, enqueued_at)
    VALUES (?, ?, ?, ?, ?);
    """, queue_items)

    transactions = [
        ("B2", "BELT-GT2-6MM-5M", "CANCELLATION", -2, 3, 0.95, "Queued for Priority Scan (High Risk Handling)", "Operator #4 (Station 1)", "Order #89201 cancelled by client while picker in transit", (now - timedelta(minutes=12)).isoformat()),
        ("A3", "FST-M3-BRASS", "MANUAL_ADJUST", -4, 6, 0.85, "Queued for Priority Scan (Discrepancy Triggered)", "Lead Supervisor (Admin)", "Cycle count discrepancy manual reduction", (now - timedelta(minutes=25)).isoformat()),
        ("A1", "MOT-NEMA17-42", "PICK", -3, 12, 0.12, "Routine - No Scan Needed", "Picker Bot #2", "Outbound dispatch batch #440", (now - timedelta(minutes=42)).isoformat()),
        ("B1", "MCU-ESP32-S3-N16", "PUT_AWAY", 10, 24, 0.18, "Routine - No Scan Needed", "Inbound Receiving", "Supplier shipment PO-99182", (now - timedelta(minutes=65)).isoformat()),
        ("C2", "ROD-T8-300-POM", "PICK", -1, 2, 0.22, "Routine - No Scan Needed", "Operator #1", "Emergency maintenance part requisition", (now - timedelta(minutes=95)).isoformat()),
        ("A2", "SRV-MG996R-HD", "PICK", -2, 5, 0.14, "Routine - No Scan Needed", "Picker Bot #1", "Assembly line replenishment kit #7", (now - timedelta(minutes=130)).isoformat()),
        ("C3", "PWR-LRS-350-24", "PICK", -4, 0, 0.28, "Routine - Cell Empty", "Operator #4 (Station 1)", "Final stock consumed for 3D printer batch", (now - timedelta(minutes=180)).isoformat()),
    ]
    cursor.executemany("""
    INSERT INTO inventory_transactions (
        cell_id, sku, transaction_type, quantity, recorded_balance_after,
        vui_generated, queue_impact, operator, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    """, transactions)

    audit_results = [
        ("A3", "FST-M3-BRASS", "M3 Brass Standoff Kit (120pc)", 118.4, 152.0, 0, "LOW", "HIGH", 2, "MISMATCH ESCALATED", None, "Visual count detected overflowing storage bin inconsistent with recorded quantity 6.", (now - timedelta(minutes=8)).isoformat()),
        ("C1", "SEN-OPT-ENDSTOP", "Optical Endstop Switches (5pk)", 41.5, 44.0, 3, "LOW", "UNCERTAIN", 0, "MARKED UNCERTAIN", None, "Camera autofocus failure and shadow occlusion. 3 illumination retries exhausted. WMS inventory count conserved.", (now - timedelta(minutes=6)).isoformat()),
        ("A1", "MOT-NEMA17-42", "NEMA17 Stepper Motor", 148.6, 145.0, 0, "MEDIUM", "MEDIUM", 0, "VERIFIED", None, "Volumetric fill matches expected quantity bounds.", (now - timedelta(minutes=14)).isoformat()),
        ("A2", "SRV-MG996R-HD", "MG996R Metal Gear Servo", 132.2, 138.0, 0, "LOW", "LOW", 0, "VERIFIED", None, "Verified inventory bounds within expected coarse boundaries.", (now - timedelta(minutes=22)).isoformat()),
        ("B1", "MCU-ESP32-S3-N16", "ESP32-S3 Dev Board 16MB", 165.1, 140.0, 0, "HIGH", "HIGH", 0, "VERIFIED", None, "Inbound batch verified immediately post-storage.", (now - timedelta(minutes=35)).isoformat()),
        ("C2", "ROD-T8-300-POM", "T8 Lead Screw 300mm + Nut", 155.3, 139.0, 0, "VERY_LOW", "VERY_LOW", 0, "VERIFIED", None, "Closed loop physical confirmation matches single tube count.", (now - timedelta(minutes=40)).isoformat()),
    ]
    cursor.executemany("""
    INSERT INTO verification_results (
        cell_id, sku, product_name, blur_metric, brightness_metric,
        retry_count, expected_category, observed_category, discrepancy_severity,
        decision_outcome, image_path, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    """, audit_results)
