from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any

CATEGORY_ORDER = ["EMPTY", "VERY_LOW", "LOW", "MEDIUM", "HIGH"]

class TransactionCreate(BaseModel):
    cell_id: str
    transaction_type: str = Field(..., description="PICK, PUT_AWAY, MANUAL_ADJUST, CANCELLATION")
    quantity: int
    operator: Optional[str] = "Station Operator"
    notes: Optional[str] = ""

class TransactionResponse(BaseModel):
    transaction_id: int
    cell_id: str
    sku: str
    transaction_type: str
    quantity: int
    recorded_balance_after: int
    vui_generated: float
    queue_impact: str
    operator: Optional[str]
    notes: Optional[str]
    created_at: str

class CellStatusResponse(BaseModel):
    cell_id: str
    product_name: str
    sku: str
    recorded_quantity: int
    expected_category: str
    last_observed_category: str
    verification_status: str
    current_vui: float
    last_verified_at: str
    queue_reason: Optional[str] = None
    x_mm: int
    y_mm: int

class QueueItemResponse(BaseModel):
    queue_id: int
    cell_id: str
    trigger_reason: str
    vui_score: float
    status: str
    enqueued_at: str
    product_name: Optional[str] = None
    sku: Optional[str] = None

class VerificationResultResponse(BaseModel):
    verification_id: int
    cell_id: str
    sku: str
    product_name: str
    blur_metric: float
    brightness_metric: float
    retry_count: int
    expected_category: str
    observed_category: str
    discrepancy_severity: int
    decision_outcome: str
    image_path: Optional[str] = None
    notes: Optional[str] = None
    created_at: str

class HardwareStatus(BaseModel):
    backend_mode: str = "Live FastAPI"
    motion_node: str = "OpenCV"
    camera_node: str = "Laptop Upload"
    latency_ms: int = 8

class GantryPosition(BaseModel):
    current_cell_id: str = "B2"
    x_mm: int = 150
    y_mm: int = 150
    is_moving: bool = False
    target_cell_id: Optional[str] = None
    status_text: str = "Holding position at B2 (150mm, 150mm)"

class RackStatusResponse(BaseModel):
    cells: List[CellStatusResponse]
    queue: List[QueueItemResponse]
    transactions: List[TransactionResponse]
    audit_logs: List[VerificationResultResponse]
    hardware_status: HardwareStatus
    gantry: GantryPosition
    kpis: Dict[str, Any]

class VuiWeights(BaseModel):
    wc: float = 0.45
    wa: float = 0.35
    wv: float = 0.50
    wt: float = 0.20

class CategoryThresholds(BaseModel):
    EMPTY: int = 0
    VERY_LOW: int = 3
    LOW: int = 8
    MEDIUM: int = 15
    HIGH: int = 9999

class ImageQualitySettings(BaseModel):
    max_retries: int = 3
    min_laplacian_blur: float = 85.0
    min_brightness: float = 60.0
    max_brightness: float = 220.0
    max_verification_age_hours: float = 4.0

class SettingsModel(BaseModel):
    vui_weights: VuiWeights = Field(default_factory=VuiWeights)
    thresholds: CategoryThresholds = Field(default_factory=CategoryThresholds)
    image_quality: ImageQualitySettings = Field(default_factory=ImageQualitySettings)


class AuthSignupRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=40)
    password: str = Field(..., min_length=4, max_length=128)
    role: Optional[str] = "Operator"


class AuthLoginRequest(BaseModel):
    username: str
    password: str


class UserResponse(BaseModel):
    id: int
    username: str
    role: str
    created_at: str


class AuthResponse(BaseModel):
    token: str
    user: UserResponse
