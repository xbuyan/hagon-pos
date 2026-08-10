import { create } from "zustand";
import { CartLine, Product } from "@/types";

interface CartState {
  lines: CartLine[];
  addProduct: (product: Product) => void;
  incrementLine: (productId: string, delta: number) => void;
  removeLine: (productId: string) => void;
  clear: () => void;
  subtotalCents: () => number;
}

export const useCartStore = create<CartState>((set, get) => ({
  lines: [],

  addProduct: (product) =>
    set((state) => {
      const existing = state.lines.find((l) => l.product.id === product.id);
      if (existing) {
        return {
          lines: state.lines.map((l) =>
            l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l
          ),
        };
      }
      return { lines: [...state.lines, { product, quantity: 1 }] };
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
    set((state) => ({ lines: state.lines.filter((l) => l.product.id !== productId) })),

  clear: () => set({ lines: [] }),

  subtotalCents: () =>
    get().lines.reduce((sum, l) => sum + l.product.price_cents * l.quantity, 0),
}));
