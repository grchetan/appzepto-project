import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { CartData } from '../types';
import { useAuth } from './AuthContext';

interface CartContextValue {
  cart: CartData | null;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  loading: boolean;
  refreshCart: () => Promise<void>;
  addToCart: (productId: string, variantId: string, quantity?: number) => Promise<void>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [cart, setCart] = useState<CartData | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const refreshCart = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<CartData>('/cart');
      setCart(res.data);
    } catch {
      setCart(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshCart();
  }, [refreshCart, user?._id]);

  const addToCart = async (productId: string, variantId: string, quantity = 1) => {
    const res = await apiRequest<CartData>('/cart/items', {
      method: 'POST',
      body: JSON.stringify({ productId, variantId, quantity }),
    });
    setCart(res.data);
    setDrawerOpen(true);
  };

  const updateQuantity = async (itemId: string, quantity: number) => {
    const res = await apiRequest<CartData>(`/cart/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    });
    setCart(res.data);
  };

  const removeItem = async (itemId: string) => {
    const res = await apiRequest<CartData>(`/cart/items/${itemId}`, {
      method: 'DELETE',
    });
    setCart(res.data);
  };

  return (
    <CartContext.Provider
      value={{
        cart,
        drawerOpen,
        setDrawerOpen,
        loading,
        refreshCart,
        addToCart,
        updateQuantity,
        removeItem,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
