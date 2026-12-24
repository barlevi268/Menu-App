import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CustomerDetails, CustomerOrderState, OrderItem, OrderItemDraft } from '../types';

const EMPTY_CUSTOMER: CustomerDetails = {
  name: '',
  phone: '',
  notes: '',
  dispatchType: 'Pickup',
  dispatchInfo: {
    address: '',
    notes: '',
  },
};

const EMPTY_STATE: CustomerOrderState = {
  items: [],
  customer: EMPTY_CUSTOMER,
  updatedAt: null,
};

const PENDING_KEY = 'customer-order:pending';
const isValidQuantity = (quantity: number) => Number.isSafeInteger(quantity) && quantity > 0;

const normalizeSelectedAddOns = (value: unknown): OrderItem['selectedAddOns'] => {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const item = entry as Partial<NonNullable<OrderItem['selectedAddOns']>[number]>;
      const groupId = typeof item.groupId === 'string' ? item.groupId : '';
      const itemId = typeof item.itemId === 'string' ? item.itemId : '';
      if (!groupId || !itemId) return null;
      return {
        groupId,
        groupName: typeof item.groupName === 'string' ? item.groupName : '',
        itemId,
        itemName: typeof item.itemName === 'string' ? item.itemName : '',
        price: typeof item.price === 'number' ? item.price : 0,
      };
    })
    .filter((entry): entry is NonNullable<OrderItem['selectedAddOns']>[number] => Boolean(entry));
};

const safeParse = (value: string | null): CustomerOrderState | null => {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as CustomerOrderState;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      items: Array.isArray(parsed.items)
        ? parsed.items
            .filter(
              (item) =>
                item?.id &&
                item.productId &&
                isValidQuantity(item.quantity) &&
                Number.isFinite(item.unitPrice) &&
                item.unitPrice >= 0
            )
            .map((item) => ({
              ...item,
              selectedAddOns: normalizeSelectedAddOns(item.selectedAddOns),
            }))
        : [],
      customer: {
        name: parsed.customer?.name ?? '',
        phone: parsed.customer?.phone ?? '',
        notes: parsed.customer?.notes ?? '',
        dispatchType:
          typeof parsed.customer?.dispatchType === 'string' &&
          parsed.customer.dispatchType.trim()
            ? parsed.customer.dispatchType.trim()
            : 'Pickup',
        dispatchInfo: {
          address: parsed.customer?.dispatchInfo?.address ?? '',
          notes: parsed.customer?.dispatchInfo?.notes ?? '',
        },
      },
      updatedAt: parsed.updatedAt ?? null,
    };
  } catch {
    return null;
  }
};

const loadState = (key: string): CustomerOrderState => {
  if (typeof window === 'undefined') return EMPTY_STATE;
  try {
    return safeParse(window.localStorage.getItem(key)) ?? EMPTY_STATE;
  } catch {
    // Storage can be blocked in embedded menus. Keep the cart in memory.
    return EMPTY_STATE;
  }
};

const createLineItemId = () => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `item_${Date.now()}_${Math.random().toString(16).slice(2)}`;
};

const buildAddOnSignature = (item: Pick<OrderItem, 'selectedAddOns'>) =>
  [...(item.selectedAddOns ?? [])]
    .sort((a, b) => `${a.groupId}:${a.itemId}`.localeCompare(`${b.groupId}:${b.itemId}`))
    .map((entry) => `${entry.groupId}:${entry.itemId}`)
    .join('|');

const isSameItem = (a: OrderItem, b: OrderItemDraft) => {
  return (
    a.productId === b.productId &&
    a.unitPrice === b.unitPrice &&
    (a.optionName ?? '') === (b.optionName ?? '') &&
    (a.variant ?? '') === (b.variant ?? '') &&
    (a.note ?? '') === (b.note ?? '') &&
    buildAddOnSignature(a) === buildAddOnSignature(b)
  );
};

export type CustomerOrderActions = {
  addItem: (item: OrderItemDraft) => void;
  updateItemQuantity: (id: string, quantity: number) => void;
  removeItem: (id: string) => void;
  restoreItem: (item: OrderItem, index: number) => void;
  clearItems: () => void;
  updateCustomer: (patch: Partial<CustomerDetails>) => void;
  updateItemNote: (id: string, note: string) => void;
};

export const useCustomerOrder = (companyId?: string | null) => {
  const storageKey = useMemo(
    () => (companyId ? `customer-order:${companyId}` : PENDING_KEY),
    [companyId]
  );
  const [state, setState] = useState<CustomerOrderState>(() => loadState(storageKey));
  const [activeKey, setActiveKey] = useState(storageKey);
  const lastSavedKey = useRef(storageKey);

  // Switch before committing so the previous company's cart is never shown or saved under this key.
  if (activeKey !== storageKey) {
    const nextState = loadState(storageKey);
    const hasPending =
      activeKey === PENDING_KEY &&
      (state.items.length > 0 || state.customer.name || state.customer.phone || state.customer.notes);
    setState(hasPending && nextState.items.length === 0 ? state : nextState);
    setActiveKey(storageKey);
  }

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(state));
      if (lastSavedKey.current === PENDING_KEY && storageKey !== PENDING_KEY) {
        window.localStorage.removeItem(PENDING_KEY);
      }
      lastSavedKey.current = storageKey;
    } catch {
      // ignore storage errors
    }
  }, [state, storageKey]);

  const addItem = useCallback((draft: OrderItemDraft) => {
    if (!isValidQuantity(draft.quantity) || !Number.isFinite(draft.unitPrice) || draft.unitPrice < 0) {
      return;
    }
    const line: OrderItem = {
      ...draft,
      id: draft.id ?? createLineItemId(),
      image: draft.image ?? null,
      variant: draft.variant ?? null,
      optionName: draft.optionName ?? null,
      selectedAddOns: normalizeSelectedAddOns(draft.selectedAddOns),
      note: draft.note ?? '',
    };
    setState((prev) => {
      const items = [...prev.items];
      const editIndex = items.findIndex((item) => item.id === draft.id);
      const matchIndex = items.findIndex((item, i) => i !== editIndex && isSameItem(item, line));
      if (matchIndex >= 0) {
        const match = items[matchIndex];
        const quantity = match.quantity + line.quantity;
        if (!isValidQuantity(quantity)) return prev;
        items[matchIndex] = { ...line, id: match.id, quantity };
        if (editIndex >= 0) items.splice(editIndex, 1);
      } else if (editIndex >= 0) {
        items[editIndex] = line;
      } else {
        items.push(line);
      }
      return { ...prev, items, updatedAt: new Date().toISOString() };
    });
  }, []);

  const updateItemQuantity = useCallback((id: string, quantity: number) => {
    if (!Number.isSafeInteger(quantity)) return;
    setState((prev) => {
      if (quantity <= 0) {
        return {
          ...prev,
          items: prev.items.filter((item) => item.id !== id),
          updatedAt: new Date().toISOString(),
        };
      }
      return {
        ...prev,
        items: prev.items.map((item) =>
          item.id === id ? { ...item, quantity } : item
        ),
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const removeItem = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.id !== id),
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const restoreItem = useCallback((item: OrderItem, index: number) => {
    setState((prev) => {
      if (prev.items.some((line) => line.id === item.id)) return prev;
      const items = [...prev.items];
      items.splice(Math.max(0, index), 0, item);
      return { ...prev, items, updatedAt: new Date().toISOString() };
    });
  }, []);

  const clearItems = useCallback(() => {
    setState((prev) => ({
      ...prev,
      items: [],
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const updateCustomer = useCallback((patch: Partial<CustomerDetails>) => {
    setState((prev) => ({
      ...prev,
      customer: {
        ...prev.customer,
        ...patch,
        dispatchInfo: patch.dispatchInfo
          ? {
              ...(prev.customer.dispatchInfo ?? { address: '', notes: '' }),
              ...patch.dispatchInfo,
            }
          : prev.customer.dispatchInfo ?? { address: '', notes: '' },
      },
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const updateItemNote = useCallback((id: string, note: string) => {
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === id ? { ...item, note } : item
      ),
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const actions: CustomerOrderActions = {
    addItem,
    updateItemQuantity,
    removeItem,
    restoreItem,
    clearItems,
    updateCustomer,
    updateItemNote,
  };

  return {
    state,
    actions,
    storageKey,
  };
};
