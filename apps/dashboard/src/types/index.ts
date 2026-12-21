export interface Business {
  id: string;
  name: string;
  type: string;
  currency: string;
  owner_id: string;
  status: string;
  address?: string | null;
  phone?: string | null;
  tax_pin?: string | null;
  vat_rate?: number;
  /** Catering/Tourism Levy % (A349: the web's printed receipts use it; 0 / absent = not levied). */
  ctl_rate?: number | null;
  logo_url?: string | null;
}

export interface Category {
  id: string;
  business_id: string;
  name: string;
  name_second?: string | null;   // multilingual phase 3 (migration 215): the tab's name in the second language
  color: string | null;
  icon: string | null;
  sort_order: number;
  status: 'active' | 'inactive';
  is_kitchen?: boolean;   // A252: routing fallback when a category has no station config
  menu_id?: string | null;   // A537: the menu it is under (Food, Soft drinks …); null = none
  created_at: string;
}

/** A537: a menu of the business (Food, Soft drinks, Alcohol, Tea …) — one per category (categories.menu_id). */
export interface Menu {
  id: string;
  name: string;
  /** Multilingual round 2 (migration 216): the menu's name in the business's second language; null = the English name. */
  name_second?: string | null;
  sort_order: number;
  active: boolean;
  color?: string | null;
  icon?: string | null;
  /** A578: the menu's hours (days of the week and time windows, lib/menuHours.ts); null / absent = always. */
  availability?: { days: number[] | null; windows: Array<{ start: string; end: string }> } | null;
  /** GET /api/menus only: how many categories it holds. */
  category_count?: number;
}

export interface Product {
  id: string;
  business_id: string;
  category_id: string | null;
  name: string;
  /** Multilingual phase 3 (migration 215): the name in the business's second language; null = English (core itemNames). */
  name_second?: string | null;
  description: string | null;
  base_price: number;
  image_url: string | null;
  has_variants: boolean;
  has_modifiers: boolean;
  track_stock: boolean;
  status: 'active' | 'inactive';
  created_at: string;
  // Minimart / barcode fields
  barcode?: string | null;
  plu_code?: string | null;
  sold_by?: 'each' | 'weight' | 'volume';
  // Petrol station fields
  is_fuel?: boolean;
  fuel_unit?: 'L' | 'gal' | null;
  // Inventory costing
  cost_price?: number | null;
  reorder_level?: number | null;
  // Joined relation
  categories?: Category | null;
}

export interface VariantOption {
  id: string;
  variant_group_id: string;
  name: string;
  name_second?: string | null;   // multilingual phase 3
  price_adjustment: number;
  sort_order: number;
  // Track C — stock impact (all optional; default = no effect)
  stock_factor?: number;
  linked_product_id?: string | null;
  linked_ingredient_id?: string | null;
  deduct_qty?: number;
}

export interface VariantGroup {
  id: string;
  product_id: string;
  name: string;
  name_second?: string | null;   // multilingual phase 3
  required: boolean;
  sort_order: number;
  variant_options: VariantOption[];
}

export interface ModifierOption {
  id: string;
  modifier_group_id: string;
  name: string;
  name_second?: string | null;   // multilingual phase 3
  price: number;
  sort_order: number;
}

export interface ModifierGroup {
  id: string;
  product_id: string;
  name: string;
  name_second?: string | null;   // multilingual phase 3
  min_select: number;
  max_select: number | null;
  sort_order: number;
  modifier_options: ModifierOption[];
}

// Selections made at the POS for a single cart item
export interface ComboComponent {
  product_id: string;
  name: string;
  name_second?: string | null;   // multilingual phase 3: the part's second-language name
  quantity: number;
  is_kitchen: boolean;
  category_id: string | null;   // A248: routes each component on its own category
}

export interface SelectedVariant {
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  /** Multilingual phase 3: the option's second-language name, set by the POS picker from VariantOption.name_second. */
  optionNameSecond?: string | null;
  priceAdjustment: number;
}

export interface SelectedModifier {
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  /** Multilingual phase 3: the option's second-language name, set by the POS picker from ModifierOption.name_second. */
  optionNameSecond?: string | null;
  price: number;
}

/** Petrol station pump */
export interface Pump {
  id: string;
  business_id: string;
  branch_id: string | null;
  fuel_product_id: string | null;
  name: string;
  status: 'idle' | 'dispensing' | 'inactive' | 'error';
  sort_order: number;
  created_at: string;
  updated_at: string;
}

/** Fuel storage tank */
export interface FuelTank {
  id: string;
  business_id: string;
  branch_id: string | null;
  fuel_product_id: string;
  name: string;
  capacity_litres: number;
  current_level: number;
  reorder_level: number;
  created_at: string;
  updated_at: string;
  products?: Pick<Product, 'id' | 'name' | 'base_price' | 'fuel_unit'>;
}

/** Parking bay session */
export interface ParkingSession {
  id: string;
  business_id: string;
  branch_id: string | null;
  bay_id: string;
  order_id: string | null;
  vehicle_plate: string | null;
  vehicle_type: string;
  rate_per_hour: number;
  started_at: string;
  ended_at: string | null;
  billed_hours: number | null;
  total_amount: number | null;
  status: 'open' | 'completed' | 'voided';
  created_at: string;
}

/** All order types the system supports */
export type OrderType =
  | 'retail'
  | 'dine_in'
  | 'takeaway'
  | 'delivery'
  | 'parking_session'
  | 'fuel_sale'
  | 'other';
