"""Pydantic v2 request and response validation schemas."""

from datetime import datetime
from decimal import Decimal
from typing import Any, List, Optional

from pydantic import BaseModel, ConfigDict, Field


# ============================================================
# Auth & Users
# ============================================================


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=150)
    password: str = Field(min_length=1, max_length=128)
    remember_me: bool = True
    device_name: Optional[str] = Field(default=None, max_length=120)


class TrustedDeviceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    user_email: Optional[str] = None
    user_name: Optional[str] = None
    role: Optional[str] = None
    device_name: str
    ip_address: Optional[str] = None
    created_at: datetime
    last_seen_at: datetime
    revoked_at: Optional[datetime] = None
    is_current: bool = False


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    phone: Optional[str] = None
    role: str
    restaurant_id: Optional[int] = None
    restaurant_name: Optional[str] = None
    is_active: bool
    last_login_at: Optional[datetime] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    device_id: Optional[int] = None
    user: UserOut


class UserCreateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=4, max_length=150)
    password: str = Field(min_length=6, max_length=128)
    role_name: str = Field(pattern="^(admin|kitchen|staff|super_admin)$")
    phone: Optional[str] = Field(default=None, max_length=40)
    restaurant_id: Optional[int] = None


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=6, max_length=128)


# ============================================================
# Restaurant & Subscriptions
# ============================================================


class RestaurantOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str
    tagline: str
    logo_url: Optional[str] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    gst_number: Optional[str] = None
    currency_symbol: str
    currency_code: str
    tax_name: str
    tax_rate: Decimal
    service_charge_rate: Decimal
    invoice_footer: str
    is_active: bool
    accept_orders: bool
    allow_legacy_table_url: bool
    delayed_order_minutes: int
    upi_id: Optional[str] = None


class RestaurantUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    tagline: Optional[str] = Field(default=None, max_length=200)
    address: Optional[str] = None
    phone: Optional[str] = Field(default=None, max_length=40)
    email: Optional[str] = Field(default=None, max_length=150)
    gst_number: Optional[str] = Field(default=None, max_length=50)
    currency_symbol: Optional[str] = Field(default=None, max_length=10)
    currency_code: Optional[str] = Field(default=None, max_length=10)
    tax_name: Optional[str] = Field(default=None, max_length=50)
    tax_rate: Optional[Decimal] = Field(default=None, ge=0, le=50)
    service_charge_rate: Optional[Decimal] = Field(default=None, ge=0, le=30)
    invoice_footer: Optional[str] = Field(default=None, max_length=255)
    accept_orders: Optional[bool] = None
    allow_legacy_table_url: Optional[bool] = None
    delayed_order_minutes: Optional[int] = Field(default=None, ge=3, le=120)
    upi_id: Optional[str] = Field(default=None, max_length=120)


class RestaurantCreateSaaSRequest(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    slug: str = Field(min_length=2, max_length=100, pattern="^[a-z0-9-]+$")
    phone: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    plan_name: str = "offline_starter"
    monthly_price: Decimal = Decimal("999.00")
    max_tables: int = Field(default=25, ge=1, le=500)


class SubscriptionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    restaurant_id: int
    plan_name: str
    status: str
    monthly_price: Decimal
    max_tables: int
    max_menu_items: int
    features_json: Optional[dict[str, Any]] = None
    starts_at: datetime
    expires_at: Optional[datetime] = None


class SubscriptionUpdateRequest(BaseModel):
    plan_name: Optional[str] = None
    status: Optional[str] = Field(
        default=None, pattern="^(trial|active|past_due|suspended|cancelled)$"
    )
    monthly_price: Optional[Decimal] = Field(default=None, ge=0)
    max_tables: Optional[int] = Field(default=None, ge=1, le=1000)
    max_menu_items: Optional[int] = Field(default=None, ge=1, le=10000)


# ============================================================
# Categories & Menu Items
# ============================================================


class CategoryCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: Optional[str] = Field(default=None, max_length=255)
    icon: Optional[str] = Field(default=None, max_length=40)
    display_order: int = 0
    is_active: bool = True


class CategoryUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    description: Optional[str] = Field(default=None, max_length=255)
    icon: Optional[str] = Field(default=None, max_length=40)
    display_order: Optional[int] = None
    is_active: Optional[bool] = None


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    restaurant_id: int
    name: str
    slug: str
    description: Optional[str] = None
    icon: Optional[str] = None
    display_order: int
    is_active: bool
    item_count: int = 0


class MenuItemCreateRequest(BaseModel):
    category_id: int
    name: str = Field(min_length=1, max_length=150)
    description: Optional[str] = None
    price: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    discount_percent: Decimal = Field(default=Decimal("0.00"), ge=0, le=90)
    special_offer_label: Optional[str] = Field(default=None, max_length=80)
    image_url: Optional[str] = Field(default=None, max_length=255)
    is_veg: bool = True
    is_available: bool = True
    is_featured: bool = False
    spice_level: str = Field(default="none", pattern="^(none|mild|medium|hot)$")
    prep_time_minutes: int = Field(default=12, ge=1, le=180)
    display_order: int = 0


class MenuItemUpdateRequest(BaseModel):
    category_id: Optional[int] = None
    name: Optional[str] = Field(default=None, min_length=1, max_length=150)
    description: Optional[str] = None
    price: Optional[Decimal] = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    discount_percent: Optional[Decimal] = Field(default=None, ge=0, le=90)
    special_offer_label: Optional[str] = Field(default=None, max_length=80)
    image_url: Optional[str] = Field(default=None, max_length=255)
    is_veg: Optional[bool] = None
    is_available: Optional[bool] = None
    is_featured: Optional[bool] = None
    spice_level: Optional[str] = Field(default=None, pattern="^(none|mild|medium|hot)$")
    prep_time_minutes: Optional[int] = Field(default=None, ge=1, le=180)
    display_order: Optional[int] = None


class MenuItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    restaurant_id: int
    category_id: int
    category_name: Optional[str] = None
    name: str
    description: Optional[str] = None
    price: Decimal
    discount_percent: Decimal
    effective_price: Decimal
    special_offer_label: Optional[str] = None
    image_url: Optional[str] = None
    is_veg: bool
    is_available: bool
    is_featured: bool
    spice_level: str
    prep_time_minutes: int
    display_order: int


# ============================================================
# Tables & Sessions
# ============================================================


class TableCreateRequest(BaseModel):
    table_number: int = Field(ge=1, le=999)
    display_name: Optional[str] = Field(default=None, max_length=60)
    section: str = Field(default="Main Hall", max_length=60)
    capacity: int = Field(default=4, ge=1, le=30)


class TableUpdateRequest(BaseModel):
    display_name: Optional[str] = Field(default=None, max_length=60)
    section: Optional[str] = Field(default=None, max_length=60)
    capacity: Optional[int] = Field(default=None, ge=1, le=30)
    status: Optional[str] = Field(
        default=None, pattern="^(available|occupied|reserved|inactive)$"
    )
    is_active: Optional[bool] = None


class TableOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    restaurant_id: int
    table_number: int
    display_name: str
    section: str
    capacity: int
    qr_token: str
    qr_image_path: Optional[str] = None
    qr_url: str
    status: str
    is_active: bool
    active_session_id: Optional[int] = None
    active_order_count: int = 0
    active_session_total: Decimal = Decimal("0.00")


class TableSessionResolveResponse(BaseModel):
    restaurant: RestaurantOut
    table_id: int
    table_number: int
    display_name: str
    section: str
    session_id: int
    session_token: str
    session_status: str


# ============================================================
# Orders
# ============================================================


class OrderItemCreate(BaseModel):
    menu_item_id: int
    quantity: int = Field(ge=1, le=50)
    special_instructions: Optional[str] = Field(default=None, max_length=300)


class CustomerOrderCreateRequest(BaseModel):
    table_number: int = Field(ge=1, le=999)
    table_token: Optional[str] = Field(default=None, max_length=80)
    session_token: Optional[str] = Field(default=None, max_length=80)
    idempotency_key: str = Field(min_length=8, max_length=100)
    customer_name: Optional[str] = Field(default=None, max_length=120)
    notes: Optional[str] = Field(default=None, max_length=500)
    items: List[OrderItemCreate] = Field(min_length=1, max_length=50)


class ManualOrderCreateRequest(BaseModel):
    table_number: Optional[int] = Field(default=None, ge=1, le=999)
    customer_name: Optional[str] = Field(default=None, max_length=120)
    notes: Optional[str] = Field(default=None, max_length=500)
    items: List[OrderItemCreate] = Field(min_length=1, max_length=50)


class OrderStatusUpdateRequest(BaseModel):
    status: str = Field(
        pattern="^(placed|accepted|preparing|ready|served|completed|cancelled)$"
    )
    note: Optional[str] = Field(default=None, max_length=255)
    cancel_reason: Optional[str] = Field(default=None, max_length=255)


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    menu_item_id: Optional[int] = None
    item_name_snapshot: str
    is_veg_snapshot: bool
    unit_price_snapshot: Decimal
    discount_percent_snapshot: Decimal
    effective_unit_price: Decimal
    quantity: int
    line_total: Decimal
    special_instructions: Optional[str] = None


class OrderStatusHistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    from_status: Optional[str] = None
    to_status: str
    changed_by_role: str
    note: Optional[str] = None
    created_at: datetime


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    order_code: str
    restaurant_id: int
    table_id: Optional[int] = None
    table_number: Optional[int] = None
    table_display_name: Optional[str] = None
    table_session_id: Optional[int] = None
    source: str
    customer_name: Optional[str] = None
    notes: Optional[str] = None
    status: str
    subtotal: Decimal
    discount_amount: Decimal
    tax_rate: Decimal
    tax_amount: Decimal
    total_amount: Decimal
    cancel_reason: Optional[str] = None
    placed_at: datetime
    accepted_at: Optional[datetime] = None
    preparing_at: Optional[datetime] = None
    ready_at: Optional[datetime] = None
    served_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    cancelled_at: Optional[datetime] = None
    elapsed_minutes: int = 0
    is_delayed: bool = False
    duplicate: bool = False
    items: List[OrderItemOut] = []
    status_history: List[OrderStatusHistoryOut] = []


# ============================================================
# Billing & Payments
# ============================================================


class InvoiceGenerateRequest(BaseModel):
    table_session_id: Optional[int] = None
    order_id: Optional[int] = None
    bill_discount_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    customer_name: Optional[str] = Field(default=None, max_length=120)
    notes: Optional[str] = Field(default=None, max_length=255)


class PaymentRecordRequest(BaseModel):
    payment_method: str = Field(pattern="^(cash|upi_manual|card_manual)$")
    amount: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    reference_number: Optional[str] = Field(default=None, max_length=100)
    verification_note: Optional[str] = Field(default=None, max_length=255)


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    invoice_id: int
    payment_method: str
    amount: Decimal
    reference_number: Optional[str] = None
    verification_note: Optional[str] = None
    status: str
    paid_at: datetime


class InvoiceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    invoice_number: str
    restaurant_id: int
    table_id: Optional[int] = None
    table_number: Optional[int] = None
    table_session_id: Optional[int] = None
    order_id: Optional[int] = None
    customer_name: Optional[str] = None
    subtotal: Decimal
    item_discount_amount: Decimal
    bill_discount_amount: Decimal
    tax_name: str
    tax_rate: Decimal
    tax_amount: Decimal
    total_amount: Decimal
    amount_paid: Decimal
    balance_due: Decimal = Decimal("0.00")
    payment_status: str
    notes: Optional[str] = None
    issued_at: datetime
    paid_at: Optional[datetime] = None
    payments: List[PaymentOut] = []
    line_items: List[OrderItemOut] = []


# ============================================================
# Waiter Requests & Feedback
# ============================================================


class WaiterRequestCreate(BaseModel):
    table_number: int = Field(ge=1, le=999)
    table_token: Optional[str] = Field(default=None, max_length=80)
    session_token: Optional[str] = Field(default=None, max_length=80)
    request_type: str = Field(
        pattern="^(call_waiter|request_bill|water|assistance)$"
    )
    note: Optional[str] = Field(default=None, max_length=255)


class WaiterRequestStatusUpdate(BaseModel):
    status: str = Field(pattern="^(pending|acknowledged|resolved)$")


class WaiterRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    table_id: int
    table_number: int
    table_display_name: str
    table_session_id: Optional[int] = None
    request_type: str
    note: Optional[str] = None
    status: str
    created_at: datetime
    resolved_at: Optional[datetime] = None


class FeedbackCreate(BaseModel):
    table_number: Optional[int] = None
    order_id: Optional[int] = None
    rating: int = Field(ge=1, le=5)
    food_rating: Optional[int] = Field(default=None, ge=1, le=5)
    service_rating: Optional[int] = Field(default=None, ge=1, le=5)
    comment: Optional[str] = Field(default=None, max_length=1000)


class FeedbackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    table_id: Optional[int] = None
    order_id: Optional[int] = None
    rating: int
    food_rating: Optional[int] = None
    service_rating: Optional[int] = None
    comment: Optional[str] = None
    created_at: datetime
