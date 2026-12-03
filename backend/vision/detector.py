import os
import cv2
import numpy as np
import logging
from typing import Dict, Any, Tuple, List, Optional
from ..models import CATEGORY_ORDER

logger = logging.getLogger("smartpick.vision")

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAPTURES_DIR = os.path.join(BASE_DIR, "captures")
BASELINES_DIR = os.path.join(BASE_DIR, "baselines")

os.makedirs(CAPTURES_DIR, exist_ok=True)
os.makedirs(BASELINES_DIR, exist_ok=True)


def calculate_discrepancy_delta(expected_cat: str, observed_cat: str) -> int:
    """Computes discrepancy severity ΔS = |Index(Expected) - Index(Observed)|."""
    if expected_cat == "UNCERTAIN" or observed_cat == "UNCERTAIN":
        return 0
    try:
        return abs(CATEGORY_ORDER.index(expected_cat) - CATEGORY_ORDER.index(observed_cat))
    except ValueError:
        return 0

def crop_cell_roi(image: np.ndarray, padding_ratio: float = 0.10) -> Tuple[np.ndarray, Tuple[int, int, int, int]]:
    """Crops the central Region of Interest (ROI) of the storage rack cell
    excluding the outer cardboard or aluminum compartment frame walls.
    
    Returns:
        (roi_image, (x1, y1, x2, y2))
    """
    h, w = image.shape[:2]
    x1 = int(w * padding_ratio)
    y1 = int(h * padding_ratio)
    x2 = int(w * (1.0 - padding_ratio))
    y2 = int(h * (1.0 - padding_ratio))
    x1, y1 = max(0, x1), max(0, y1)
    x2, y2 = min(w, x2), min(h, y2)
    return image[y1:y2, x1:x2], (x1, y1, x2, y2)

def map_metrics_to_category(fill_pct: float, item_count: int) -> str:
    """Maps continuous fill percentage and detected item count to the 5 coarse categories:
    - < 5% fill / 0 items -> EMPTY
    - 5% – 20% fill / 1–2 items -> VERY_LOW
    - 20% – 45% fill / 3–5 items -> LOW
    - 45% – 75% fill / 6–10 items -> MEDIUM
    - >= 75% fill / 11+ items -> HIGH

    Combines volumetric fill and discrete item count using the higher urgency/occupancy tier,
    so both bulky items (few large boxes) and small dense items (many small boxes) classify accurately.
    """
    if item_count == 0 and fill_pct < 4.0:
        return "EMPTY"

    # Volumetric fill tier (0..4)
    if fill_pct < 5.0:
        fill_tier = 0
    elif fill_pct < 20.0:
        fill_tier = 1
    elif fill_pct < 45.0:
        fill_tier = 2
    elif fill_pct < 75.0:
        fill_tier = 3
    else:
        fill_tier = 4

    # Discrete count tier (0..4)
    if item_count == 0:
        count_tier = 0
    elif item_count <= 2:
        count_tier = 1
    elif item_count <= 5:
        count_tier = 2
    elif item_count <= 10:
        count_tier = 3
    else:
        count_tier = 4

    tier = max(fill_tier, count_tier)
    # Guard against noise-only empty floor (< 4% fill with 0 valid contours already handled above)
    if tier == 0 and item_count > 0:
        tier = 1
    return CATEGORY_ORDER[tier]


def _is_full_bin_background_contour(
    bx: int, by: int, bw: int, bh: int, area: float, roi_w: int, roi_h: int
) -> bool:
    """Detects degenerate background/frame contours spanning almost the entire ROI."""
    total_area = max(1, roi_w * roi_h)
    touches_left = bx <= 2
    touches_top = by <= 2
    touches_right = (bx + bw) >= (roi_w - 2)
    touches_bottom = (by + bh) >= (roi_h - 2)
    edges_touched = sum([touches_left, touches_top, touches_right, touches_bottom])
    if (area / total_area) > 0.85 and edges_touched >= 3:
        return True
    if bw >= roi_w * 0.94 and bh >= roi_h * 0.94 and edges_touched == 4:
        return True
    return False


def run_opencv_occupancy(
    roi: np.ndarray,
    cell_id: str,
    roi_coords: Tuple[int, int, int, int],
    padding_ratio: float = 0.10,
) -> Tuple[str, float, int, List[Dict[str, Any]]]:
    """Zero-training OpenCV foreground occupancy and contour analysis.

    Uses baseline background subtraction when `backend/baselines/{cell_id}.jpg` exists;
    otherwise uses border-calibrated Otsu/saturation foreground segmentation with
    morphological cleanup and noise/background contour filtering.
    """
    roi_h, roi_w = roi.shape[:2]
    total_roi_pixels = max(1, roi_h * roi_w)
    baseline_path = os.path.join(BASELINES_DIR, f"{cell_id}.jpg")

    roi_blur_bgr = cv2.GaussianBlur(roi, (5, 5), 0)
    roi_gray = cv2.cvtColor(roi_blur_bgr, cv2.COLOR_BGR2GRAY)

    used_baseline = False
    mask = np.zeros((roi_h, roi_w), dtype=np.uint8)

    # 1. Baseline background differencing if empty frame was calibrated
    if os.path.exists(baseline_path):
        base_img = cv2.imread(baseline_path)
        if base_img is not None and base_img.size > 0:
            base_roi, _ = crop_cell_roi(base_img, padding_ratio=padding_ratio)
            if base_roi.shape[:2] != (roi_h, roi_w):
                base_roi = cv2.resize(base_roi, (roi_w, roi_h), interpolation=cv2.INTER_AREA)
            base_blur_bgr = cv2.GaussianBlur(base_roi, (5, 5), 0)

            diff_bgr = cv2.absdiff(roi_blur_bgr, base_blur_bgr)
            diff_max = np.max(diff_bgr, axis=2)
            _, mask = cv2.threshold(diff_max, 26, 255, cv2.THRESH_BINARY)

            open_k = cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5))
            close_k = cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5))
            mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, open_k, iterations=1)
            mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, close_k, iterations=2)
            used_baseline = True

    # 2. Fallback: Border-calibrated Otsu + color/saturation segmentation (no baseline)
    if not used_baseline:
        roi_hsv = cv2.cvtColor(roi_blur_bgr, cv2.COLOR_BGR2HSV)
        luma_spread = float(np.percentile(roi_gray, 96) - np.percentile(roi_gray, 4))
        sat_p96 = float(np.percentile(roi_hsv[:, :, 1], 96))

        # Low-contrast empty bin guard (avoids amplifying subtle floor shading with Otsu)
        if luma_spread < 20.0 and sat_p96 < 40.0:
            mask = np.zeros((roi_h, roi_w), dtype=np.uint8)
        else:
            # Sample outer 4% border ring inside ROI to estimate floor brightness & color
            bw_margin = max(4, int(roi_w * 0.04))
            bh_margin = max(4, int(roi_h * 0.04))
            border_samples = np.concatenate([
                roi_gray[:bh_margin, :].ravel(),
                roi_gray[-bh_margin:, :].ravel(),
                roi_gray[:, :bw_margin].ravel(),
                roi_gray[:, -bw_margin:].ravel(),
            ])
            floor_luma = float(np.median(border_samples))

            otsu_thresh, otsu_bright = cv2.threshold(
                roi_gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU
            )

            # Choose polarity relative to floor so dark floors don't invert into full-ROI blobs
            if floor_luma <= otsu_thresh:
                luma_mask = otsu_bright
            else:
                luma_mask = cv2.bitwise_not(otsu_bright)

            # Also include high-contrast color distance from median floor BGR (catches mid-tone colored boxes)
            border_bgr = np.concatenate([
                roi_blur_bgr[:bh_margin, :].reshape(-1, 3),
                roi_blur_bgr[-bh_margin:, :].reshape(-1, 3),
                roi_blur_bgr[:, :bw_margin].reshape(-1, 3),
                roi_blur_bgr[:, -bw_margin:].reshape(-1, 3),
            ], axis=0)
            floor_bgr = np.median(border_bgr, axis=0).astype(np.int16)
            color_dist = np.max(np.abs(roi_blur_bgr.astype(np.int16) - floor_bgr), axis=2).astype(np.uint8)
            _, color_mask = cv2.threshold(color_dist, 30, 255, cv2.THRESH_BINARY)

            combined = cv2.bitwise_or(luma_mask, color_mask)

            # Open with 3x3 to sever thin bridges between neighboring items, then mild close to fill interiors
            open_k = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
            close_k = cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5))
            mask = cv2.morphologyEx(combined, cv2.MORPH_OPEN, open_k, iterations=1)
            mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, close_k, iterations=1)

    # Find contours representing individual inventory items
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    min_item_area = max(120, int(total_roi_pixels * 0.008))

    valid_contours = []
    valid_boxes = []
    item_count = 0
    for cnt in contours:
        area = cv2.contourArea(cnt)
        if area < min_item_area:
            continue
        bx, by, bw, bh = cv2.boundingRect(cnt)
        if _is_full_bin_background_contour(bx, by, bw, bh, area, roi_w, roi_h):
            continue
        item_count += 1
        valid_contours.append(cnt)
        valid_boxes.append({
            "x": bx + roi_coords[0],
            "y": by + roi_coords[1],
            "width": bw,
            "height": bh,
            "label": f"Item #{item_count}",
            "confidence": round(min(0.99, 0.72 + (area / total_roi_pixels) * 1.8), 2),
        })

    # Compute true footprint fill% from filled valid contours (excludes noise & background seams)
    filled_mask = np.zeros((roi_h, roi_w), dtype=np.uint8)
    if valid_contours:
        cv2.drawContours(filled_mask, valid_contours, -1, 255, cv2.FILLED)
    fg_pixels = cv2.countNonZero(filled_mask)
    fill_pct = min(100.0, (fg_pixels / float(total_roi_pixels)) * 100.0)

    category = map_metrics_to_category(fill_pct, item_count)
    return category, fill_pct, item_count, valid_boxes


def generate_synthetic_cell_frame(cell_id: str, expected_category: str) -> np.ndarray:
    """Generates a high-contrast synthetic camera frame for testing without live hardware.

    Bin walls sit in the outer margin (<10% padding) so the central ROI contains only
    the clean bin floor and inventory items.
    Item counts & approximate fill:
      EMPTY=0 (~0%), VERY_LOW=2 (~11%), LOW=4 (~25%), MEDIUM=8 (~50%), HIGH=13 (~78%)
    """
    img = np.zeros((480, 640, 3), dtype=np.uint8)
    img[:] = (22, 26, 34)  # Outer frame / bin rim

    # Bin interior floor covers beyond the 10% ROI (x=42..598, y=32..448 vs ROI 64..576, 48..432)
    cv2.rectangle(img, (42, 32), (598, 448), (64, 76, 94), 3)
    cv2.rectangle(img, (45, 35), (595, 445), (28, 35, 46), -1)

    cat_items = {
        "EMPTY":    0,
        "VERY_LOW": 2,
        "LOW":      4,
        "MEDIUM":   8,
        "HIGH":     13,
    }
    target_count = cat_items.get(expected_category, 4)

    item_palette = [
        (220, 160,  40),  # Warm amber / cardboard
        ( 60, 180, 230),  # Cyan blue
        ( 80, 200,  90),  # Green
        (200,  70,  60),  # Red
        (180, 100, 220),  # Purple
        (230, 200,  50),  # Yellow
        (100, 220, 180),  # Teal
        ( 50, 130, 220),  # Blue
        (230, 130,  60),  # Orange
        (160, 220,  80),  # Lime
        (220,  80, 160),  # Pink
        (100, 190, 230),  # Light blue
        (230, 180, 100),  # Peach
    ]

    # 4x4 grid safely inside the 10% ROI (x=80..560, y=64..416) with clear inter-item gaps
    cols, rows = 4, 4
    grid_x0, grid_y0 = 80, 64
    slot_w = (560 - grid_x0) // cols  # 120 px
    slot_h = (416 - grid_y0) // rows  # 88 px

    rng = np.random.RandomState(abs(hash(cell_id + expected_category)) % 100000)
    all_slots = [(c, r) for r in range(rows) for c in range(cols)]
    rng.shuffle(all_slots)
    chosen_slots = all_slots[:target_count]

    for idx, (col, row) in enumerate(chosen_slots):
        iw = int(slot_w * rng.uniform(0.76, 0.84))  # ~91–100 px
        ih = int(slot_h * rng.uniform(0.74, 0.82))  # ~65–72 px
        pad_x = (slot_w - iw) // 2
        pad_y = (slot_h - ih) // 2
        px = grid_x0 + col * slot_w + pad_x
        py = grid_y0 + row * slot_h + pad_y

        color = item_palette[idx % len(item_palette)]
        cv2.rectangle(img, (px, py), (px + iw, py + ih), color, -1)
        cv2.rectangle(img, (px, py), (px + iw, py + ih), (245, 248, 255), 2)
        cv2.circle(img, (px + iw // 2, py + ih // 2), 5, (255, 255, 255), -1)
        cv2.putText(
            img, f"I{idx + 1}", (px + 6, py + 18),
            cv2.FONT_HERSHEY_SIMPLEX, 0.42, (255, 255, 255), 1, cv2.LINE_AA
        )

    return img

def detect_quantity_category(
    image_bytes: bytes,
    cell_id: str = "A1",
    expected_category: str = "LOW",
    padding_ratio: float = 0.10
) -> Dict[str, Any]:
    """Runs OpenCV occupancy detection on an uploaded bin image (or synthetic test frame):
    1. Crops central ROI of the cell (excluding outer walls).
    2. Runs baseline subtraction or border-calibrated Otsu/color occupancy analysis.
    3. Maps metrics to 5 coarse categories (EMPTY, VERY_LOW, LOW, MEDIUM, HIGH).
    4. Annotates ROI & detected boxes and saves to `backend/captures/{cell_id}_latest.jpg`.
    """
    image = None
    if image_bytes and len(image_bytes) > 64:
        np_arr = np.frombuffer(image_bytes, np.uint8)
        image = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)

    if image is None or image.size == 0:
        logger.info(f"Generating synthetic frame for Cell {cell_id} ({expected_category})")
        image = generate_synthetic_cell_frame(cell_id, expected_category)

    roi, roi_coords = crop_cell_roi(image, padding_ratio=padding_ratio)
    x1, y1, x2, y2 = roi_coords

    method = "opencv_occupancy"
    confidence = 0.95
    observed_category, fill_pct, detected_count, bounding_boxes = run_opencv_occupancy(
        roi, cell_id, roi_coords, padding_ratio=padding_ratio
    )

    # 4. Annotate Preview Image
    annotated = image.copy()

    # Draw ROI Box (Cyan)
    cv2.rectangle(annotated, (x1, y1), (x2, y2), (230, 200, 30), 2)
    cv2.putText(
        annotated, f"CELL ROI [{cell_id}]",
        (x1 + 6, y1 + 22), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (230, 200, 30), 2
    )

    # Draw individual detected item bounding boxes
    for item in bounding_boxes:
        ix, iy, iw, ih = item["x"], item["y"], item["width"], item["height"]
        cv2.rectangle(annotated, (ix, iy), (ix + iw, iy + ih), (50, 210, 80), 2)
        cv2.putText(
            annotated, item["label"],
            (ix, max(20, iy - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (50, 210, 80), 1
        )

    # Draw Top HUD Telemetry Banner
    h_img, w_img = annotated.shape[:2]
    cv2.rectangle(annotated, (0, 0), (w_img, 38), (15, 20, 28), -1)
    hud_text = f"SmartPick Vision | Cell: {cell_id} | Cat: {observed_category} | Fill: {fill_pct:.1f}% | Count: {detected_count} | Mode: {method.upper()}"
    cv2.putText(
        annotated, hud_text,
        (12, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.50, (240, 245, 255), 1, cv2.LINE_AA
    )

    # 5. Save latest processed capture
    latest_filename = f"{cell_id}_latest.jpg"
    latest_path = os.path.join(CAPTURES_DIR, latest_filename)
    cv2.imwrite(latest_path, annotated)

    return {
        "observed_category": observed_category,
        "fill_percentage": round(fill_pct, 1),
        "detected_count": detected_count,
        "detection_method": method,
        "annotated_image_path": f"/captures/{latest_filename}",
        "confidence": confidence,
        "bounding_boxes": bounding_boxes,
    }

def capture_baseline_frame(cell_id: str, image_bytes: Optional[bytes] = None) -> str:
    """Saves the current frame of an empty cell as its baseline reference for OpenCV background comparison."""
    baseline_filename = f"{cell_id}.jpg"
    baseline_path = os.path.join(BASELINES_DIR, baseline_filename)

    if image_bytes and len(image_bytes) > 64:
        np_arr = np.frombuffer(image_bytes, np.uint8)
        img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
    else:
        img = generate_synthetic_cell_frame(cell_id, "EMPTY")

    cv2.imwrite(baseline_path, img)
    return baseline_path
