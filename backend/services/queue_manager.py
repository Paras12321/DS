import sqlite3
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional
from ..database import get_db_connection

def get_active_queue(conn: Optional[sqlite3.Connection] = None) -> List[Dict[str, Any]]:
    """Fetches verification queue ordered highest to lowest by VUI score."""
    close_conn = False
    if conn is None:
        conn = get_db_connection()
        close_conn = True

    cursor = conn.cursor()
    cursor.execute("""
    SELECT q.queue_id, q.cell_id, q.trigger_reason, q.vui_score, q.status, q.enqueued_at,
           c.product_name, c.sku
    FROM verification_queue q
    LEFT JOIN inventory_cells c ON q.cell_id = c.cell_id
    WHERE q.status != 'COMPLETED'
    ORDER BY q.vui_score DESC, q.enqueued_at ASC;
    """)
    rows = [dict(r) for r in cursor.fetchall()]

    if close_conn:
        conn.close()
    return rows

def enqueue_cell(cell_id: str, trigger_reason: str, vui_score: float, conn: Optional[sqlite3.Connection] = None) -> Dict[str, Any]:
    """Adds a cell to the verification queue or updates its priority if already present."""
    close_conn = False
    if conn is None:
        conn = get_db_connection()
        close_conn = True

    cursor = conn.cursor()
    now_iso = datetime.now(timezone.utc).isoformat()

    # Check if already in queue
    cursor.execute("SELECT queue_id, vui_score FROM verification_queue WHERE cell_id = ? AND status != 'COMPLETED'", (cell_id,))
    existing = cursor.fetchone()

    if existing:
        new_vui = max(existing["vui_score"], float(vui_score))
        cursor.execute("""
        UPDATE verification_queue
        SET trigger_reason = ?, vui_score = ?, status = 'QUEUED', enqueued_at = ?
        WHERE queue_id = ?;
        """, (trigger_reason, new_vui, now_iso, existing["queue_id"]))
        queue_id = existing["queue_id"]
    else:
        cursor.execute("""
        INSERT INTO verification_queue (cell_id, trigger_reason, vui_score, status, enqueued_at)
        VALUES (?, ?, ?, 'QUEUED', ?);
        """, (cell_id, trigger_reason, float(vui_score), now_iso))
        queue_id = cursor.lastrowid

    # Also update cell's queue reason in inventory_cells
    cursor.execute("""
    UPDATE inventory_cells
    SET queue_reason = ?, current_vui = max(current_vui, ?), verification_status = CASE WHEN verification_status = 'VERIFIED' THEN 'PENDING' ELSE verification_status END
    WHERE cell_id = ?;
    """, (trigger_reason, float(vui_score), cell_id))

    conn.commit()
    if close_conn:
        conn.close()

    return {"queue_id": queue_id, "cell_id": cell_id, "vui_score": vui_score, "status": "QUEUED"}

def prioritize_item(identifier: Any, conn: Optional[sqlite3.Connection] = None) -> bool:
    """Escalates an item in queue to VUI 1.0."""
    close_conn = False
    if conn is None:
        conn = get_db_connection()
        close_conn = True

    cursor = conn.cursor()
    # Check if identifier is integer or cell_id string
    if str(identifier).isdigit():
        cursor.execute("UPDATE verification_queue SET vui_score = 1.0 WHERE queue_id = ?;", (int(identifier),))
    else:
        cursor.execute("UPDATE verification_queue SET vui_score = 1.0 WHERE cell_id = ?;", (str(identifier),))

    conn.commit()
    affected = cursor.rowcount > 0
    if close_conn:
        conn.close()
    return affected

def remove_item(identifier: Any, conn: Optional[sqlite3.Connection] = None) -> bool:
    """Removes an item from the verification queue."""
    close_conn = False
    if conn is None:
        conn = get_db_connection()
        close_conn = True

    cursor = conn.cursor()
    if str(identifier).isdigit():
        cursor.execute("DELETE FROM verification_queue WHERE queue_id = ?;", (int(identifier),))
    else:
        cursor.execute("DELETE FROM verification_queue WHERE cell_id = ?;", (str(identifier),))

    conn.commit()
    affected = cursor.rowcount > 0
    if close_conn:
        conn.close()
    return affected

def set_scanning_status(cell_id: str, conn: Optional[sqlite3.Connection] = None):
    """Marks queue item as currently SCANNING."""
    close_conn = False
    if conn is None:
        conn = get_db_connection()
        close_conn = True

    cursor = conn.cursor()
    cursor.execute("UPDATE verification_queue SET status = 'SCANNING' WHERE cell_id = ?;", (cell_id,))
    conn.commit()
    if close_conn:
        conn.close()

def remove_or_complete_cell(cell_id: str, conn: Optional[sqlite3.Connection] = None):
    """Removes cell from queue upon scan completion and clears queue_reason."""
    close_conn = False
    if conn is None:
        conn = get_db_connection()
        close_conn = True

    cursor = conn.cursor()
    cursor.execute("DELETE FROM verification_queue WHERE cell_id = ?;", (cell_id,))
    cursor.execute("UPDATE inventory_cells SET queue_reason = NULL WHERE cell_id = ?;", (cell_id,))
    conn.commit()
    if close_conn:
        conn.close()
