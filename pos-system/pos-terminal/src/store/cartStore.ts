import { create } from "zustand";
import { CartLine, Product } from "@/types";

interface HeldCart {
  id: string;
  lines: CartLine[];
  customerName?: string;
  heldAt: string;
}

interface CartState {
  lines: CartLine[];
  customerName: string;
  customerPhone: string;
  saleNotes: string;
  heldCarts: HeldCart[];
  addProduct: (product: Product, quantity?: number) => void;
  setQuantity: (productId: string, quantity: number) => void;
  incrementLine: (productId: string, delta: number) => void;
  removeLine: (productId: string) => void;
  setCustomer: (name: string, phone?: string) => void;
  setNotes: (notes: string) => void;
  clear: () => void;
  holdCart: () => void;
  recallCart: (heldId: string) => void;
  subtotalCents: () => number;
  taxCents: () => number;
  totalCents: () => number;
}

export const useCartStore = create<CartState>((set, get) => ({
  lines: [],
  customerName: "",
  customerPhone: "",
  saleNotes: "",
  heldCarts: [],

  addProduct: (product, quantity = 1) =>
    set((state) => {
      const existingIndex = state.lines.findIndex((l) => l.product.id === product.id);
      if (existingIndex >= 0) {
        const updated = [...state.lines];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + quantity,
        };
        return { lines: updated };
      }
      return { lines: [...state.lines, { product, quantity }] };
    }),

  setQuantity: (productId, quantity) =>
    set((state) => {
      if (quantity <= 0) {
        return { lines: state.lines.filter((l) => l.product.id !== productId) };
      }
      return {
        lines: state.lines.map((l) =>
          l.product.id === productId ? { ...l, quantity } : l
        ),
      };
    }),

  incrementLine: (productId, delta) =>
    set((state) => ({
      lines: state.lines
        .map((l) =>
          l.product.id === productId ? { ...l, quantity: l.quantity + delta } : l
        )
        .filter((l) => l.quantity > 0),
    })),

  removeLine: (productId) =>
    set((state) => ({
      lines: state.lines.filter((l) => l.product.id !== productId),
    })),

  setCustomer: (customerName, customerPhone = "") =>
    set({ customerName, customerPhone }),

  setNotes: (saleNotes) => set({ saleNotes }),

  clear: () =>
    set({
      lines: [],
      customerName: "",
      customerPhone: "",
      saleNotes: "",
    }),

  holdCart: () =>
    set((state) => {
      if (state.lines.length === 0) return state;
      const held: HeldCart = {
        id: `held-${Date.now()}`,
        lines: state.lines,
        customerName: state.customerName || `Customer #${state.heldCarts.length + 1}`,
        heldAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      return {
        heldCarts: [held, ...state.heldCarts],
        lines: [],
        customerName: "",
        customerPhone: "",
        saleNotes: "",
      };
    }),

  recallCart: (heldId: string) =>
    set((state) => {
      const target = state.heldCarts.find((h) => h.id === heldId);
      if (!target) return state;
      return {
        lines: target.lines,
        customerName: target.customerName || "",
        heldCarts: state.heldCarts.filter((h) => h.id !== heldId),
      };
    }),

  subtotalCents: () =>
    get().lines.reduce((sum, l) => sum + l.product.price_cents * l.quantity, 0),

  taxCents: () => {
    // 16% VAT included
    const sub = get().subtotalCents();
    return Math.round(sub * (0.16 / 1.16));
  },

  totalCents: () => get().subtotalCents(),
}));
