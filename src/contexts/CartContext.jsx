import { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { useAuth } from './AuthContext';
import { getLivePrice } from '../utils/pricing';

const CartContext = createContext(null);

function loadCart(key) {
  if (!key) return [];
  try {
    return JSON.parse(localStorage.getItem(key) || '[]');
  } catch {
    return [];
  }
}

export function CartProvider({ children }) {
  const { currentUser } = useAuth();
  const storageKey = currentUser ? `zwh_cart_${currentUser.uid}` : null;
  const [cart, setCart] = useState(() => ({ key: storageKey, items: loadCart(storageKey) }));

  // Swap carts during render when the signed-in user changes, so one user's items never get saved under another's key.
  if (cart.key !== storageKey) {
    setCart({ key: storageKey, items: loadCart(storageKey) });
  }

  useEffect(() => {
    if (cart.key) localStorage.setItem(cart.key, JSON.stringify(cart.items));
  }, [cart]);

  useEffect(() => {
    localStorage.removeItem('zwh_cart');
  }, []);

  // Discounts depend on today's date, so prices are recomputed from expiryDate instead of trusting the stored value.
  const cartItems = useMemo(
    () => cart.items.map((i) => ({ ...i, ...getLivePrice(i.approvedPrice, i.expiryDate) })),
    [cart.items]
  );

  function setItems(updater) {
    setCart((prev) => ({ ...prev, items: updater(prev.items) }));
  }

  function addToCart(product, qty = 1, { replace = false } = {}) {
    if (!replace && cart.items.length > 0 && cart.items[0].hostMarketId !== product.hostMarketId) {
      return 'conflict';
    }
    setItems((prev) => {
      const base = replace ? [] : prev;
      const existing = base.find((i) => i.id === product.id);
      if (existing) {
        return base.map((i) =>
          i.id === product.id ? { ...i, qty: Math.min(i.qty + qty, product.quantity) } : i
        );
      }
      return [...base, { ...product, qty }];
    });
    return 'added';
  }

  function removeFromCart(productId) {
    setItems((prev) => prev.filter((i) => i.id !== productId));
  }

  function updateQty(productId, qty) {
    if (qty <= 0) return removeFromCart(productId);
    setItems((prev) => prev.map((i) => (i.id === productId ? { ...i, qty } : i)));
  }

  function clearCart() {
    setItems(() => []);
  }

  const cartTotal = cartItems.reduce((sum, i) => sum + i.discountedPrice * i.qty, 0);
  const cartCount = cartItems.reduce((sum, i) => sum + i.qty, 0);

  return (
    <CartContext.Provider value={{ cartItems, addToCart, removeFromCart, updateQty, clearCart, cartTotal, cartCount }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}
