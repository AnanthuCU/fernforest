// API contract shared between the portal's pages and its API routes.
// Shapes match the rows returned by apps/fernforest-portal/lib/server.

export interface NewLead {
  name: string;
  phone?: string;
  email?: string;
}

export interface Lead extends NewLead {
  id: number;
  createdAt: string;
}

export interface NewOrderItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  size?: string;
}

export interface OrderItem extends NewOrderItem {
  id: number;
  orderId?: number;
}

export interface NewOrder {
  name: string;
  phone: string;
  address: string;
  notes?: string;
  total: number;
  items: NewOrderItem[];
}

export interface Order extends Omit<NewOrder, "items"> {
  id: number;
  createdAt: string;
  items: OrderItem[];
}

/** Body of POST /api/orders. `saveAddress` only applies to signed-in customers. */
export interface OrderRequest extends NewOrder {
  saveAddress?: boolean;
}

export interface CustomerProfile {
  id: string;
  name: string;
  email: string;
  image: string | null;
  phone: string | null;
}

export interface ProfileUpdate {
  name?: string;
  phone?: string | null;
}

export interface NewAddress {
  label?: string;
  name: string;
  phone: string;
  address: string;
  isDefault?: boolean;
}

export interface Address extends Required<NewAddress> {
  id: number;
  createdAt: string;
}

// ── Grow planner (admin) ──────────────────────────────────────────────
// Dates are plain "YYYY-MM-DD" strings (no time zone).

export interface NewGrowCrop {
  name: string;
  growDays: number;
  soakHours: number;
  seedGramsPerTray: number;
  seedTbspPerTray: number;
  wateringsCool: number;
  waterMlCool: number;
  wateringsNormal: number;
  waterMlNormal: number;
  wateringsHot: number;
  waterMlHot: number;
}

/**
 * How often and how much to water, per weather condition:
 * waterings per day, and ml per tray each time (0 ml = not set).
 */
export interface Watering {
  wateringsCool: number;
  waterMlCool: number;
  wateringsNormal: number;
  waterMlNormal: number;
  wateringsHot: number;
  waterMlHot: number;
}

export interface GrowCrop extends NewGrowCrop {
  id: number;
  active: boolean;
}

export type GrowStatus = "planned" | "soaked" | "sown" | "harvested";

export interface GrowPlanItem extends Watering {
  id: number;
  planId: number;
  cropId: number;
  cropName: string;
  trays: number;
  /** Copied from the crop when the line was added. */
  growDays: number;
  soakHours: number;
  seedGramsPerTray: number;
  seedTbspPerTray: number;
  // Watering comes from the crop's current settings (it's care guidance, not a date).
  /** marketDate minus growDays. */
  sowDate: string;
  status: GrowStatus;
  yieldGrams: number | null;
}

export interface GrowPlan {
  id: number;
  marketDate: string;
  notes: string | null;
  items: GrowPlanItem[];
}

export interface NewGrowPlan {
  marketDate: string;
  notes?: string;
  items: { cropId: number; trays: number }[];
}

export interface GrowItemUpdate {
  trays?: number;
  status?: GrowStatus;
  yieldGrams?: number | null;
}
