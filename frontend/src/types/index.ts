export type OrderStatus =
  | "placed"
  | "accepted"
  | "preparing"
  | "ready"
  | "served"
  | "completed"
  | "cancelled";

export interface Restaurant {
  id: number;
  name: string;
  slug: string;
  tagline: string;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  gst_number: string | null;
  currency_symbol: string;
  currency_code: string;
  tax_name: string;
  tax_rate: number | string;
  service_charge_rate: number | string;
  invoice_footer: string;
  is_active: boolean;
  accept_orders: boolean;
  allow_legacy_table_url: boolean;
  delayed_order_minutes: number;
  upi_id: string | null;
}

export interface Category {
  id: number;
  restaurant_id: number;
  name: string;
  slug: string;
  description: string | null;
  icon: string | null;
  display_order: number;
  is_active: boolean;
  item_count: number;
}

export interface MenuItem {
  id: number;
  restaurant_id: number;
  category_id: number;
  category_name: string | null;
  name: string;
  description: string | null;
  price: number | string;
  discount_percent: number | string;
  effective_price: number | string;
  special_offer_label: string | null;
  image_url: string | null;
  is_veg: boolean;
  is_available: boolean;
  is_featured: boolean;
  spice_level: "none" | "mild" | "medium" | "hot";
  prep_time_minutes: number;
  display_order: number;
}

export interface TableSessionResolve {
  restaurant: Restaurant;
  table_id: number;
  table_number: number;
  display_name: string;
  section: string;
  session_id: number;
  session_token: string;
  session_status: string;
}

export interface RestaurantTable {
  id: number;
  restaurant_id: number;
  table_number: number;
  display_name: string;
  section: string;
  capacity: number;
  qr_token: string;
  qr_image_path: string | null;
  qr_url: string;
  status: "available" | "occupied" | "reserved" | "inactive";
  is_active: boolean;
  active_session_id: number | null;
  active_order_count: number;
  active_session_total: number | string;
}

export interface OrderItem {
  id: number;
  menu_item_id: number | null;
  item_name_snapshot: string;
  is_veg_snapshot: boolean;
  unit_price_snapshot: number | string;
  discount_percent_snapshot: number | string;
  effective_unit_price: number | string;
  quantity: number;
  line_total: number | string;
  special_instructions: string | null;
}

export interface OrderStatusHistory {
  id: number;
  from_status: string | null;
  to_status: OrderStatus;
  changed_by_role: string;
  note: string | null;
  created_at: string;
}

export interface Order {
  id: number;
  order_code: string;
  restaurant_id: number;
  table_id: number | null;
  table_number: number | null;
  table_display_name: string | null;
  table_session_id: number | null;
  source: "qr" | "manual";
  customer_name: string | null;
  notes: string | null;
  status: OrderStatus;
  subtotal: number | string;
  discount_amount: number | string;
  tax_rate: number | string;
  tax_amount: number | string;
  total_amount: number | string;
  cancel_reason: string | null;
  placed_at: string;
  accepted_at: string | null;
  preparing_at: string | null;
  ready_at: string | null;
  served_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  elapsed_minutes: number;
  is_delayed: boolean;
  duplicate: boolean;
  items: OrderItem[];
  status_history: OrderStatusHistory[];
}

export interface Payment {
  id: number;
  invoice_id: number;
  payment_method: "cash" | "upi_manual" | "card_manual";
  amount: number | string;
  reference_number: string | null;
  verification_note: string | null;
  status: string;
  paid_at: string;
}

export interface Invoice {
  id: number;
  invoice_number: string;
  restaurant_id: number;
  table_id: number | null;
  table_number: number | null;
  table_session_id: number | null;
  order_id: number | null;
  customer_name: string | null;
  subtotal: number | string;
  item_discount_amount: number | string;
  bill_discount_amount: number | string;
  tax_name: string;
  tax_rate: number | string;
  tax_amount: number | string;
  total_amount: number | string;
  amount_paid: number | string;
  balance_due: number | string;
  payment_status: "unpaid" | "partially_paid" | "paid" | "void";
  notes: string | null;
  issued_at: string;
  paid_at: string | null;
  payments: Payment[];
  line_items: OrderItem[];
}

export interface WaiterRequest {
  id: number;
  table_id: number;
  table_number: number;
  table_display_name: string;
  table_session_id: number | null;
  request_type: "call_waiter" | "request_bill" | "water" | "assistance";
  note: string | null;
  status: "pending" | "acknowledged" | "resolved";
  created_at: string;
  resolved_at: string | null;
}

export interface User {
  id: number;
  full_name: string;
  email: string;
  phone: string | null;
  role: "admin" | "kitchen" | "staff" | "super_admin";
  restaurant_id: number | null;
  restaurant_name: string | null;
  is_active: boolean;
  last_login_at: string | null;
}

export interface CartItem {
  menuItem: MenuItem;
  quantity: number;
  specialInstructions: string;
}

export interface AnalyticsOverview {
  kpis: {
    today_revenue: number;
    today_orders: number;
    active_tables: number;
    total_tables: number;
    pending_orders: number;
    completed_orders_today: number;
    avg_order_value: number;
    pending_waiter_requests: number;
    total_paid_revenue: number;
  };
  best_sellers: {
    name: string;
    is_veg: boolean;
    quantity: number;
    revenue: number;
  }[];
  charts: {
    daily: { label: string; date: string; revenue: number; orders: number }[];
    weekly: { label: string; revenue: number; orders: number }[];
    monthly: { label: string; revenue: number; orders: number }[];
  };
}
