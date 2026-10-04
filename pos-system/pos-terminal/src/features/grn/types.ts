import type { GRNItem } from "@/types";

export interface GRNLineForm extends GRNItem {
  product_mode: "catalog" | "manual";
  manual_sku: string;
  manual_unit: string;
  manual_price_cents: number;
  manual_reorder_level: number;
}
