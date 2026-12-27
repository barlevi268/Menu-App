import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Settings } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import MenuBrand from './components/MenuBrand';
import { getMenuTheme } from './utils/menuTheme';
import { buildMenuMeta, cleanText, isMenuPreferences, mergeMenuPreferences } from './utils/menuPreferences';
import OrderMenu from './components/OrderMenu';
import { getBagIssues, productKey } from './utils/bag';
import { getOrderProgress, isActiveOrderStatus, type OrderTracking } from './utils/orderStatus';
import './order.css';
import type {
  CategoryGroup,
  MenuAddOnGroup,
  MenuAddOnGroupAssignment,
  MenuAddOnItem,
  MenuCategory,
  MenuItem,
  MenuPreferences,
  OrderItem,
  OrderItemDraft,
} from './types';
import ImageViewer from './components/ImageViewer';
import ProductCard from './components/ProductCard';
import ProductLine from './components/ProductLine';
import ProductDetailOverlay from './components/ProductDetailOverlay';
import GalleryModal from './components/GalleryModal';
import OrderFloatingButton, { type AddedItem } from './components/OrderFloatingButton';
import OrderSummaryPanel from './components/OrderSummaryPanel';
import OrderDetailsPanel, { type DispatchOption } from './components/OrderDetailsPanel';
import OrderStatusPanel from './components/OrderStatusPanel';
import { preloadBagStage } from './components/BagStage';
import { useCustomerOrder } from './hooks/useCustomerOrder';
import { apiFetch, logger } from '../telemetry';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.orda.co';
const MENU_CACHE_VERSION = 2;
const MENU_CACHE_PREFIX = 'menu-cache-v2';
const MENU_IMAGE_CACHE = 'menu-images-v1';
const DEFAULT_DISPATCH_OPTIONS: DispatchOption[] = [
  { key: 'Pickup', label: 'Pickup', requiresAddress: false },
  { key: 'Delivery', label: 'Delivery', requiresAddress: true },
];

const formatDispatchLabel = (value: string) =>
  value
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());

const getDispatchDisplayLabel = (key: string) => {
  if (key.trim().toLowerCase() === 'presetdelivery') return 'Delivery';
  return formatDispatchLabel(key);
};

const parseDispatchOptions = (preferences: MenuPreferences | null): DispatchOption[] => {
  const dispatchMap = preferences?.dispatchTypes ?? preferences?.dispatchTyeps;
  if (!dispatchMap || typeof dispatchMap !== 'object') {
    return DEFAULT_DISPATCH_OPTIONS;
  }

  const parsed = Object.entries(dispatchMap)
    .filter(([, config]) => config && config.enabled !== false)
    .map(([key, config]) => {
      const rawLocations = config?.locations;
      const locationValues = Array.isArray(rawLocations)
        ? rawLocations
        : Object.values(rawLocations ?? {});
      const presetLocations = locationValues
        .map((location) => {
          const name = typeof location?.name === 'string' ? location.name.trim() : '';
          const address =
            typeof location?.address === 'string' ? location.address.trim() : '';
          if (!name || !address) return null;
          return { name, address };
        })
        .filter((location): location is { name: string; address: string } => Boolean(location));

      const normalizedKey = key.trim();
      const requiresAddress =
        presetLocations.length > 0 || normalizedKey.toLowerCase().includes('delivery');

      return {
        key: normalizedKey,
        label: getDispatchDisplayLabel(normalizedKey),
        instructions: config?.instructions ?? null,
        requiresAddress,
        presetLocations,
      };
    })
    .filter(option => option.key.length > 0 &&
      (option.key.toLowerCase() !== 'presetdelivery' || option.presetLocations.length > 0));

  if (parsed.filter(option => option.label === 'Delivery').length > 1) {
    parsed.forEach(option => {
      if (option.key.toLowerCase() === 'presetdelivery') option.label = 'Delivery to a listed location';
    });
  }
  return parsed;
};

type MenuAppProps = {
  customerOrdersMode?: boolean;
};

type OrderStage = 'menu' | 'summary' | 'details' | 'success' | 'status';

type MenuCachePayload = {
  version: number;
  cachedAt: string;
  companyId: string | null;
  companyName: string | null;
  company?: any | null;
  preferences: MenuPreferences | null;
  items: MenuItem[];
};

const getMenuCacheKey = (companyKey: string | null, ordering: boolean) =>
  `${MENU_CACHE_PREFIX}:${ordering ? 'order' : 'menu'}:${companyKey ?? 'default'}`;

const readMenuCache = (cacheKey: string): MenuCachePayload | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MenuCachePayload;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.version !== MENU_CACHE_VERSION) return null;
    if (!Array.isArray(parsed.items)) return null;
    return parsed;
  } catch {
    return null;
  }
};

const writeMenuCache = (cacheKey: string, payload: MenuCachePayload) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(cacheKey, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
};

const collectImageUrls = (
  items: MenuItem[],
  preferences: MenuPreferences | null
) => {
  const urls = new Set<string>();
  items.forEach((item) => {
    if (item.image) urls.add(item.image);
  });

  if (preferences?.coverPhotoUrl) urls.add(preferences.coverPhotoUrl);
  if (preferences?.logoUrl) urls.add(preferences.logoUrl);

  if (preferences?.menuTypes) {
    Object.values(preferences.menuTypes).forEach((menuType) => {
      if (Array.isArray(menuType?.images)) {
        menuType.images.forEach((url) => {
          if (url) urls.add(url);
        });
      }
    });
  }

  return Array.from(urls);
};

const getCompanyIdFromPath = () => {
  const params = new URLSearchParams(window.location.search);
  const paramId = params.get('companyId') || params.get('id');

  const segments = window.location.pathname.split('/').filter(Boolean);
  if (paramId) return paramId;
  if (segments[0] === 'o') return null;
  if (segments[0] === 'menu' || segments[0] === 'order') {
    if (segments[1] === 'status') return null;
    return segments[1];
  }
  return segments[0];
};

const getOrderIdFromPath = () => {
  const segments = window.location.pathname.split('/').filter(Boolean);
  if (segments[0] === 'o') return segments[1] || null;
  const statusIndex = segments.indexOf('status');
  if (statusIndex === -1) return null;
  return segments[statusIndex + 1] || null;
};

const getLinkedOrderId = () => {
  const params = new URLSearchParams(window.location.search);
  return params.get('orderId') || params.get('status') || getOrderIdFromPath();
};

// Links in order texts (/o/:id) carry no company, so ask the order whose branding and menu to show.
// Undefined while loading, null when the order can't say.
function useOrderCompany(orderId: string | null) {
  const [found, setFound] = useState<{ orderId: string; companyId: string | null } | null>(null);
  useEffect(() => {
    if (!orderId) return;
    let active = true;
    const controller = new AbortController();
    const finish = (companyId: string | null) => {
      if (active) setFound({ orderId, companyId });
      active = false;
    };
    const timer = window.setTimeout(() => { finish(null); controller.abort(); }, 6000);
    apiFetch(`${API_BASE_URL}/public/customer-orders/${encodeURIComponent(orderId)}/status`, {
      headers: { Accept: 'application/json' }, signal: controller.signal,
    })
      .then(res => (res.ok ? res.json() : null))
      .then(data => finish(typeof data?.companyId === 'string' ? data.companyId : null))
      .catch(() => finish(null));
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [orderId]);
  return found && found.orderId === orderId ? found.companyId : undefined;
}

const getReservationCustomerIdFromQuery = () => {
  const params = new URLSearchParams(window.location.search);
  return params.get('reservationCustomerId') || params.get('customerId') || null;
};

const getReservationSlotIdFromQuery = () => {
  const params = new URLSearchParams(window.location.search);
  return params.get('reservationSlotId') || params.get('slotId') || null;
};

const getReservationPaxFromQuery = () => {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('pax');
  if (!raw) return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1) return null;
  return Math.floor(parsed);
};

const getActiveOrderStorageKey = (companyId?: string | null) =>
  companyId ? `customer-order:active:${companyId}` : 'customer-order:active:pending';

export default function MenuApp({ customerOrdersMode = false }: MenuAppProps) {
  const location = useLocation();
  const pathCompany = getCompanyIdFromPath();
  const linkedOrderId = customerOrdersMode && !pathCompany ? getLinkedOrderId() : null;
  const linkedCompany = useOrderCompany(linkedOrderId);
  if (linkedOrderId && linkedCompany === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center" role="status">
        <span className="h-16 w-16 rounded-full border-4 border-slate-400 border-t-transparent motion-safe:animate-spin" />
        <span className="sr-only">Finding your order</span>
      </div>
    );
  }
  const companyKey = pathCompany ?? linkedCompany ?? import.meta.env.VITE_COMPANY_ID ?? null;
  return (
    <MenuExperience
      key={`${customerOrdersMode}:${location.pathname}${location.search}`}
      customerOrdersMode={customerOrdersMode}
      requestCompanyId={companyKey}
    />
  );
}

function MenuExperience({ customerOrdersMode, requestCompanyId }: {
  customerOrdersMode: boolean;
  requestCompanyId: string | null;
}) {
  const baseUrl = API_BASE_URL;
  const isDev = useMemo(() => import.meta.env.VITE_IS_DEV === 'true', []);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedProduct, setSelectedProduct] = useState<MenuItem | null>(null);
  const [detailVisible, setDetailVisible] = useState<boolean>(false);
  const [imageViewerVisible, setImageViewerVisible] = useState(false);
  const [products, setProducts] = useState<MenuItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [menuError, setMenuError] = useState(false);
  const [companyName, setCompanyName] = useState<string | null>(null);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [loadedImages, setLoadedImages] = useState<Set<string>>(new Set());
  const [apiPreferences, setApiPreferences] = useState<MenuPreferences | null>(null);
  const [previewPreferences, setPreviewPreferences] = useState<MenuPreferences | null>(null);
  const menuPreferences = useMemo(
    () => mergeMenuPreferences(apiPreferences, previewPreferences),
    [apiPreferences, previewPreferences]
  );
  const { categories: menuCategories, groups: categoryGroups } = useMemo(
    () => buildMenuMeta(products, menuPreferences),
    [products, menuPreferences.categories, menuPreferences.menuTypes]
  );
  const { color, foreground } = getMenuTheme(menuPreferences.themeColor);
  const logoUrl = cleanText(menuPreferences.logoUrl) || null;
  const coverPhotoUrl = cleanText(menuPreferences.coverPhotoUrl) || null;
  const footerText = cleanText(menuPreferences.footerText);
  const contactPhone = cleanText(menuPreferences.resturantPhone);
  const dialNumber = contactPhone.replace(/[^+\d]/g, '');
  const darkMode = menuPreferences.darkMode === true;
  const expandOptions = menuPreferences.expandOptions === true;
  const paperView = menuPreferences.paperView === true;
  const showPriceRange = menuPreferences.showPriceRange !== false;
  const [imageOverrides, setImageOverrides] = useState<Record<string, string>>({});
  const [selectedVariant, setSelectedVariant] = useState<string | null>(null);
  const [selectedGalleryId, setSelectedGalleryId] = useState<string | null>(null);
  const [galleryImageIndex, setGalleryImageIndex] = useState(0);
  const [galleryImageViewerVisible, setGalleryImageViewerVisible] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<OrderItem | null>(null);
  const [justAdded, setJustAdded] = useState<AddedItem | null>(null);

  const categoryButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const categoryHeaderRefs = useRef<Record<string, HTMLHeadingElement | null>>({});
  const menuViewedSentRef = useRef(false);
  const isAutoScrollingRef = useRef(false);
  const statusRequestRef = useRef(false);
  const statusCheckRef = useRef<string | null>(null);
  const hasHydratedFromCacheRef = useRef(false);
  const hydratedCacheKeyRef = useRef<string | null>(null);
  const imageOverridesRef = useRef<Record<string, string>>({});
  const companyDetailsRef = useRef<any | null>(null);

  const orderedCategoryIds = useMemo(
    () => menuCategories.filter((c) => c.id !== 'all').map((c) => c.id),
    [menuCategories]
  );

  const { state: orderState, actions: orderActions } = useCustomerOrder(companyId);
  const [{ orderStage, previousStage }, setOrderStage] = React.useReducer(
    (state: { orderStage: OrderStage; previousStage: OrderStage }, next: OrderStage) =>
      ({ orderStage: next, previousStage: state.orderStage }),
    { orderStage: 'menu', previousStage: 'menu' }
  );
  const [orderId, setOrderId] = useState<string | null>(null);
  const [paymentLink, setPaymentLink] = useState<string | null>(null);
  const [reservationCustomerId, setReservationCustomerId] = useState<string | null>(null);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [statusData, setStatusData] = useState<OrderTracking | null>(null);
  const [isStatusLoading, setIsStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const orderTotal = useMemo(
    () => orderState.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [orderState.items]
  );
  const dispatchOptions = useMemo(
    () => parseDispatchOptions(menuPreferences),
    [menuPreferences]
  );
  const orderItemsCount = useMemo(
    () => orderState.items.reduce((sum, item) => sum + item.quantity, 0),
    [orderState.items]
  );
  const canOrder = Boolean(companyId && !menuError && dispatchOptions.length > 0);
  const ongoingStatus = statusData?.status ?? null;
  const hasOngoingOrder = Boolean(orderId && isActiveOrderStatus(ongoingStatus));
  const bagIssues = useMemo(() => getBagIssues(orderState.items, products), [orderState.items, products]);
  const statusLink = useMemo(() => {
    if (!orderId || typeof window === 'undefined') return null;
    const url = new URL(window.location.href);
    url.pathname = `/o/${encodeURIComponent(orderId)}`;
    url.search = '';
    const company = requestCompanyId ?? companyId;
    if (company) url.searchParams.set('companyId', company);
    return url.toString();
  }, [orderId, requestCompanyId, companyId]);

  const getStoredActiveOrderId = React.useCallback(() => {
    if (typeof window === 'undefined') return null;
    try {
      const key = getActiveOrderStorageKey(companyId);
      const stored = window.localStorage.getItem(key);
      if (stored) return stored;
      if (companyId) {
        return window.localStorage.getItem(getActiveOrderStorageKey(null));
      }
    } catch {
      // ignore
    }
    return null;
  }, [companyId]);

  const setStoredActiveOrderId = React.useCallback(
    (id: string) => {
      if (typeof window === 'undefined') return;
      try {
        const key = getActiveOrderStorageKey(companyId);
        window.localStorage.setItem(key, id);
        if (companyId) {
          window.localStorage.removeItem(getActiveOrderStorageKey(null));
        }
      } catch {
        // ignore
      }
    },
    [companyId]
  );

  const clearStoredActiveOrderId = React.useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(getActiveOrderStorageKey(companyId));
      window.localStorage.removeItem(getActiveOrderStorageKey(null));
    } catch {
      // ignore
    }
  }, [companyId]);

  useEffect(() => {
    if (!customerOrdersMode && orderStage !== 'menu') {
      setOrderStage('menu');
    }
  }, [customerOrdersMode, orderStage]);

  useEffect(() => {
    if (orderStage !== 'details' && submitError) {
      setSubmitError(null);
    }
  }, [orderStage, submitError]);

  useEffect(() => {
    if (hasOngoingOrder && (orderStage === 'summary' || orderStage === 'details')) {
      setOrderStage('status');
      return;
    }
    if (orderStage === 'details' && !isSubmittingOrder &&
        (!canOrder || orderState.items.length === 0 || bagIssues.size > 0)) {
      setOrderStage('summary');
    }
  }, [orderStage, orderState.items.length, bagIssues, isSubmittingOrder, hasOngoingOrder, canOrder]);

  useEffect(() => {
    if (!customerOrdersMode) return;
    if (typeof window === 'undefined') return;
    const linkedOrderId = getLinkedOrderId();
    const linkedCustomerId = getReservationCustomerIdFromQuery();
    if (linkedOrderId) {
      setOrderId(linkedOrderId);
      setOrderStage('status');
      setStoredActiveOrderId(linkedOrderId);
    }
    if (linkedCustomerId) {
      setReservationCustomerId(linkedCustomerId);
    }
  }, [customerOrdersMode, setStoredActiveOrderId]);

  // Checking out: the tracker comes next.
  useEffect(() => {
    if (orderStage === 'details') preloadBagStage();
  }, [orderStage]);

  const STICKY_OFFSET = customerOrdersMode ? 118 : 130;
  const scrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  const scrollToCategoryHeader = (id: string) => {
    if (id === 'all') {
      window.scrollTo({ top: 0, behavior: scrollBehavior });
      return;
    }
    const el = categoryHeaderRefs.current[id];
    if (!el) return;
    const nav = categoryButtonRefs.current[id]?.closest('nav');
    const offset = nav?.offsetHeight ?? STICKY_OFFSET;
    const y = el.getBoundingClientRect().top + window.scrollY - offset - 12;
    isAutoScrollingRef.current = true;
    window.scrollTo({ top: y, behavior: scrollBehavior });
    window.setTimeout(() => {
      isAutoScrollingRef.current = false;
    }, 600);
  };

  useEffect(() => {
    let ticking = false;
    const handle = () => {
      ticking = false;
      if (isAutoScrollingRef.current) return;
      const offset = STICKY_OFFSET + 8;
      let candidateAbove: { id: string; dist: number } | null = null;
      let candidateBelow: { id: string; dist: number } | null = null;

      for (const id of orderedCategoryIds) {
        const el = categoryHeaderRefs.current[id];
        if (!el) continue;
        const top = el.getBoundingClientRect().top - offset;
        if (top <= 0) {
          const d = Math.abs(top);
          if (!candidateAbove || d < candidateAbove.dist) candidateAbove = { id, dist: d };
        } else {
          if (!candidateBelow || top < candidateBelow.dist) candidateBelow = { id, dist: top };
        }
      }

      const nextId = (candidateAbove?.id ?? candidateBelow?.id) || null;
      if (nextId && nextId !== selectedCategory) {
        setSelectedCategory(nextId);
      }

    };

    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(handle);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    onScroll();

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [STICKY_OFFSET, orderedCategoryIds, selectedCategory, customerOrdersMode, orderStage]);

  useEffect(() => {
    const btn = categoryButtonRefs.current[selectedCategory];
    if (btn && customerOrdersMode && btn.parentElement) {
      const bar = btn.parentElement;
      bar.scrollTo({ left: btn.offsetLeft - (bar.clientWidth - btn.offsetWidth) / 2, behavior: scrollBehavior });
    } else {
      btn?.scrollIntoView({ behavior: scrollBehavior, inline: 'center', block: 'nearest' });
    }
  }, [selectedCategory, customerOrdersMode, scrollBehavior]);

  const postPublicEvent = React.useCallback(
    async (payload: Record<string, unknown>) => {
      try {
        await fetch(`${baseUrl}/public/analytics/events`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(payload),
        });
      } catch (error) {
        console.warn('Failed to post public analytics event:', error);
      }
    },
    [baseUrl]
  );

  const trackMenuViewed = React.useCallback(
    (resolvedCompanyId: string | null) => {
      if (!resolvedCompanyId || menuViewedSentRef.current) return;
      menuViewedSentRef.current = true;
      void postPublicEvent({
        companyId: resolvedCompanyId,
        publicEventType: 'customer-menu-viewed',
        properties: { channel: 'web' },
      });
    },
    [postPublicEvent]
  );

  const trackItemViewed = React.useCallback(
    (entityId?: string | null) => {
      if (!companyId || !entityId) return;
      void postPublicEvent({
        companyId,
        publicEventType: 'customer-menu-item-viewd',
        entityId,
      });
    },
    [companyId, postPublicEvent]
  );

  const buildLineNotes = (item: OrderItem) => {
    const parts: string[] = [];
    if (item.variant) parts.push(`Variant: ${item.variant}`);
    if (item.optionName) parts.push(`Option: ${item.optionName}`);
    if ((item.selectedAddOns ?? []).length > 0) {
      const byGroup = (item.selectedAddOns ?? []).reduce<Record<string, string[]>>(
        (acc, addOn) => {
          if (!acc[addOn.groupName]) {
            acc[addOn.groupName] = [];
          }
          acc[addOn.groupName].push(addOn.itemName);
          return acc;
        },
        {}
      );
      const addOnSummary = Object.entries(byGroup)
        .map(([groupName, itemNames]) => `${groupName}: ${itemNames.join(', ')}`)
        .join('; ');
      if (addOnSummary) parts.push(`Add-ons: ${addOnSummary}`);
    }
    if (item.note) parts.push(item.note);
    return parts.length > 0 ? parts.join(' | ') : undefined;
  };

  type DraftOrderLine = {
    id?: string | null;
    customerOrderLineId?: string | null;
    customer_order_line_id?: string | null;
    orderLineId?: string | null;
    lineId?: string | null;
    customerMenuItemId?: string | null;
    customerMenuId?: string | null;
    menuItemId?: string | null;
    itemId?: string | null;
    customerMenuItem?: { id?: string | null } | null;
    quantity?: number | null;
    notes?: string | null;
  };

  type CustomerOrderLinePayload = {
    customerMenuItemId: string;
    quantity: number;
    notes?: string;
    customerOrderLineId?: string;
  };

  const normalizeNote = (value?: string | null) => (value ?? '').trim();

  const buildCustomerOrderLines = (items: OrderItem[]): CustomerOrderLinePayload[] =>
    items.map((item) => ({
      customerMenuItemId: item.productId,
      quantity: item.quantity,
      notes: buildLineNotes(item),
    }));

  const extractDraftLines = (draftData: Record<string, unknown> | null): DraftOrderLine[] => {
    if (!draftData || typeof draftData !== 'object') return [];
    const lines =
      (draftData as { customerOrderLines?: DraftOrderLine[] }).customerOrderLines ??
      (draftData as { orderLines?: DraftOrderLine[] }).orderLines ??
      (draftData as { lines?: DraftOrderLine[] }).lines ??
      (draftData as { customerOrder?: { customerOrderLines?: DraftOrderLine[] } }).customerOrder
        ?.customerOrderLines ??
      (draftData as { order?: { customerOrderLines?: DraftOrderLine[] } }).order
        ?.customerOrderLines ??
      (draftData as { data?: { customerOrderLines?: DraftOrderLine[] } }).data
        ?.customerOrderLines ??
      (draftData as { items?: DraftOrderLine[] }).items ??
      [];
    return Array.isArray(lines) ? lines : [];
  };

  const getDraftLineId = (line: DraftOrderLine): string | null => {
    return (
      line.customerOrderLineId ??
      line.customer_order_line_id ??
      line.id ??
      line.orderLineId ??
      line.lineId ??
      null
    );
  };

  const getDraftProductId = (line: DraftOrderLine): string | null => {
    return (
      line.customerMenuItemId ??
      line.customerMenuId ??
      line.menuItemId ??
      line.itemId ??
      line.customerMenuItem?.id ??
      null
    );
  };

  const attachDraftLineIds = (
    lines: CustomerOrderLinePayload[],
    draftLines: DraftOrderLine[]
  ): CustomerOrderLinePayload[] => {
    if (draftLines.length === 0) return lines;
    const available = [...draftLines];

    const consumeMatch = (
      line: CustomerOrderLinePayload,
      predicate: (draft: DraftOrderLine) => boolean
    ) => {
      const matchIndex = available.findIndex(predicate);
      if (matchIndex < 0) return line;
      const [matched] = available.splice(matchIndex, 1);
      const lineId = matched ? getDraftLineId(matched) : null;
      if (!lineId) return line;
      return { ...line, customerOrderLineId: lineId };
    };

    const strictMatched = lines.map((line) =>
      consumeMatch(line, (draft) => {
        const draftProductId = getDraftProductId(draft);
        if (!draftProductId || draftProductId !== line.customerMenuItemId) return false;
        const draftNotes = normalizeNote(draft.notes);
        const lineNotes = normalizeNote(line.notes);
        if (draftNotes !== lineNotes) return false;
        if (typeof draft.quantity === 'number' && draft.quantity !== line.quantity) {
          return false;
        }
        return true;
      })
    );

    const relaxedMatched = strictMatched.map((line) => {
      if (line.customerOrderLineId) return line;
      return consumeMatch(line, (draft) => {
        const draftProductId = getDraftProductId(draft);
        if (!draftProductId || draftProductId !== line.customerMenuItemId) return false;
        if (typeof draft.quantity === 'number' && draft.quantity !== line.quantity) {
          return false;
        }
        return true;
      });
    });

    return relaxedMatched.map((line) => {
      if (line.customerOrderLineId) return line;
      const fallback = available.shift();
      const fallbackId = fallback ? getDraftLineId(fallback) : null;
      if (!fallbackId) return line;
      return { ...line, customerOrderLineId: fallbackId };
    });
  };

  const buildOrderNotes = () => {
    const trimmed = orderState.customer.notes.trim();
    return trimmed ? trimmed : undefined;
  };

  const getResponseError = async (res: Response) => {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        const data = await res.json();
        if (data?.message) return String(data.message);
        return JSON.stringify(data);
      } catch {
        // ignore
      }
    }
    try {
      const text = await res.text();
      if (text) return text.slice(0, 200);
    } catch {
      // ignore
    }
    return `Request failed with status ${res.status}`;
  };

  const createReservationCustomer = React.useCallback(async () => {
    if (reservationCustomerId) return reservationCustomerId;
    if (typeof window === 'undefined') return null;
    const slotId = getReservationSlotIdFromQuery();
    if (!slotId) return null;

    const name = orderState.customer.name.trim();
    if (!name) {
      throw new Error('Please enter your name to continue.');
    }

    const payload = {
      slotId,
      pax: getReservationPaxFromQuery() ?? 1,
      customerName: name,
      customerMobileNumber: orderState.customer.phone.trim() || undefined,
    };

    const res = await apiFetch(`${baseUrl}/reservations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new Error(await getResponseError(res));
    }

    const data = await res.json();
    const createdId = data?.customerId ?? data?.customer?.id ?? null;
    if (!createdId) {
      throw new Error('Failed to create customer profile.');
    }
    setReservationCustomerId(createdId);
    return createdId;
  }, [
    baseUrl,
    reservationCustomerId,
    orderState.customer.name,
    orderState.customer.phone,
  ]);

  useEffect(() => {
    if (!customerOrdersMode || isLoading || !companyId) return;
    const selected = dispatchOptions.find(
      (option) => option.key === orderState.customer.dispatchType
    );
    const fallback = dispatchOptions[0];
    const currentAddress = (orderState.customer.dispatchInfo?.address ?? '').trim();

    if (!selected) {
      if (!fallback) return;
      orderActions.updateCustomer({
        dispatchType: fallback.key,
        dispatchInfo: {
          ...(orderState.customer.dispatchInfo ?? { address: '', notes: '' }),
          address: fallback.presetLocations?.[0]?.address ?? '',
        },
      });
      return;
    }

    if (selected.presetLocations && selected.presetLocations.length > 0) {
      const hasMatchingPreset = selected.presetLocations.some(
        (location) => location.address === currentAddress
      );
      if (!hasMatchingPreset) {
        orderActions.updateCustomer({
          dispatchInfo: {
            ...(orderState.customer.dispatchInfo ?? { address: '', notes: '' }),
            address: selected.presetLocations[0].address,
          },
        });
      }
    }
  }, [dispatchOptions, orderActions, orderState.customer.dispatchInfo, orderState.customer.dispatchType, isLoading, customerOrdersMode, companyId]);

  const handleSubmitOrder = React.useCallback(async () => {
    if (isSubmittingOrder || hasOngoingOrder || bagIssues.size) return;
    setSubmitError(null);

    if (!canOrder) {
      setSubmitError('Online ordering is currently unavailable.');
      return;
    }
    if (!companyId) {
      setSubmitError('Missing company information. Please refresh the page.');
      return;
    }
    if (orderState.items.length === 0) {
      setSubmitError('Your order is empty.');
      return;
    }
    const customerName = orderState.customer.name.trim();
    const customerPhone = orderState.customer.phone.trim();
    const dispatchType = orderState.customer.dispatchType;
    const selectedDispatchOption =
      dispatchOptions.find((option) => option.key === dispatchType) ?? null;
    const requiresDispatchAddress = Boolean(selectedDispatchOption?.requiresAddress);
    const dispatchInfo = orderState.customer.dispatchInfo ?? { address: '', notes: '' };
    const dispatchAddress = dispatchInfo.address.trim();
    const dispatchNotes = dispatchInfo.notes.trim();
    if (!customerName || !customerPhone) {
      setSubmitError('Please enter your name and phone number.');
      return;
    }
    if (!selectedDispatchOption) {
      setSubmitError('Please choose how to receive your order.');
      return;
    }
    if (requiresDispatchAddress && !dispatchAddress) {
      setSubmitError('Please enter your delivery address.');
      return;
    }

    const totalAmount = Number(orderTotal.toFixed(2));
    const customerOrderLines = buildCustomerOrderLines(orderState.items);
    const orderNotes = buildOrderNotes();

    try {
      setIsSubmittingOrder(true);
      const reservationId = await createReservationCustomer();

      const draftPayload: Record<string, unknown> = {
        customerName,
        customerPhone,
        customerOrderLines,
        status: 'draft',
        totalAmount,
        orderNotes,
      };
      draftPayload.dispatchType = dispatchType;
      if (requiresDispatchAddress) {
        draftPayload.dispatchInfo = {
          address: dispatchAddress,
          notes: dispatchNotes || undefined,
        };
      }
      if (reservationId) {
        draftPayload.customerId = reservationId;
      }

      const draftRes = await apiFetch(`${baseUrl}/public/customer-orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(draftPayload),
      });

      if (!draftRes.ok) {
        throw new Error(await getResponseError(draftRes));
      }

      const draftData = await draftRes.json();
      const draftId = draftData?.id ?? draftData?.orderId ?? null;
      if (!draftId) {
        throw new Error('Failed to create a draft order.');
      }

      const draftLines = extractDraftLines(draftData ?? null);
      const submitLines = attachDraftLineIds(customerOrderLines, draftLines);

      const submitPayload: Record<string, unknown> = {
        customerOrderLines: submitLines,
        status: 'received',
        totalAmount,
        orderNotes,
      };
      submitPayload.dispatchType = dispatchType;
      if (requiresDispatchAddress) {
        submitPayload.dispatchInfo = {
          address: dispatchAddress,
          notes: dispatchNotes || undefined,
        };
      }
      if (reservationId) {
        submitPayload.reservationCustomerId = reservationId;
      }

      const submitRes = await apiFetch(`${baseUrl}/public/customer-orders/${draftId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(submitPayload),
      });

      if (!submitRes.ok) {
        throw new Error(await getResponseError(submitRes));
      }

      // The server has received the order. A missing payment link must never prompt a second order.
      const submitData = await submitRes.json().catch(() => null);
      const resolvedOrderId = submitData?.id ?? draftId;
      const paymentUrl = submitData?.payment?.paymentLink ?? submitData?.payment?.payment_link ?? submitData?.paymentLink ?? null;
      orderActions.clearItems();
      orderActions.updateCustomer({
        notes: '',
        dispatchInfo: { ...orderState.customer.dispatchInfo, notes: '' },
      });
      setOrderId(resolvedOrderId);
      setPaymentLink(paymentUrl);
      setStoredActiveOrderId(resolvedOrderId);
      setStatusError(null);
      setStatusData({
        status: submitData?.status ?? 'received',
        orderNumber: submitData?.orderNumber ?? null,
        dispatchType: submitData?.dispatchType ?? dispatchType ?? null,
        paymentStatus: submitData?.payment?.status ?? null,
        paymentAmount:
          typeof submitData?.payment?.amount === 'number' ? submitData.payment.amount : totalAmount,
        paymentLink: paymentUrl,
      });
      setOrderStage('success');
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : 'Failed to submit order. Please try again.'
      );
    } finally {
      setIsSubmittingOrder(false);
    }
  }, [
    baseUrl,
    companyId,
    canOrder,
    createReservationCustomer,
    dispatchOptions,
    isSubmittingOrder,
    bagIssues,
    hasOngoingOrder,
    orderActions.clearItems,
    orderActions.updateCustomer,
    orderState.items,
    orderState.customer,
    orderTotal,
    setStoredActiveOrderId,
  ]);

  const handleOpenPayment = React.useCallback(() => {
    if (!paymentLink || typeof window === 'undefined') return;
    window.open(paymentLink, '_blank', 'noopener,noreferrer');
  }, [paymentLink]);

  const fetchOrderStatus = React.useCallback(
    async (targetId: string) => {
      if (statusRequestRef.current) return null;
      statusRequestRef.current = true;
      setIsStatusLoading(true);
      try {
        const res = await apiFetch(`${baseUrl}/public/customer-orders/${targetId}/status`, {
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
          throw new Error(await getResponseError(res));
        }
        const data = await res.json();
        setStatusError(null);
        const paymentFromStatus = data?.payment ?? null;
        const paymentUrl =
          paymentFromStatus?.paymentLink ??
          paymentFromStatus?.payment_link ??
          data?.paymentLink ??
          null;

        setStatusData(prev => ({
          status: data?.status ?? prev?.status ?? null,
          orderNumber: data?.orderNumber ?? prev?.orderNumber ?? null,
          dispatchType: data?.dispatchType ?? prev?.dispatchType ?? null,
          progressMessage: typeof data?.progressMessage === 'string' ? data.progressMessage : null,
          paymentStatus: paymentFromStatus?.status ?? prev?.paymentStatus ?? null,
          paymentAmount: typeof paymentFromStatus?.amount === 'number'
            ? paymentFromStatus.amount : prev?.paymentAmount ?? data?.totalAmount ?? null,
          paymentLink: paymentUrl ?? prev?.paymentLink ?? null,
        }));

        if (paymentUrl) {
          setPaymentLink(paymentUrl);
        }
        return data;
      } catch (error) {
        setStatusError(
          error instanceof Error ? error.message : 'Failed to fetch status. Please retry.'
        );
        return null;
      } finally {
        setIsStatusLoading(false);
        statusRequestRef.current = false;
      }
    },
    [baseUrl]
  );

  useEffect(() => {
    if (!customerOrdersMode || !companyId || orderStage !== 'menu') return;
    if (orderId && ongoingStatus && !hasOngoingOrder) {
      clearStoredActiveOrderId();
      setOrderId(null);
      setStatusData(null);
      setPaymentLink(null);
      return;
    }
    const storedId = getStoredActiveOrderId();
    if (!storedId || statusCheckRef.current === storedId || hasOngoingOrder) return;
    statusCheckRef.current = storedId;
    void fetchOrderStatus(storedId).then(data => {
      if (data?.status && !isActiveOrderStatus(data.status)) clearStoredActiveOrderId();
      else if (data?.status) setOrderId(storedId);
    });
  }, [customerOrdersMode, companyId, orderStage, orderId, ongoingStatus, hasOngoingOrder,
    getStoredActiveOrderId, clearStoredActiveOrderId, fetchOrderStatus]);

  const fetchOrderInfo = React.useCallback(
    async (targetId: string) => {
      if (paymentLink) return;
      try {
        const res = await apiFetch(`${baseUrl}/public/customer-orders/${targetId}`, {
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return;
        const data = await res.json();
        const paymentUrl = data?.payment?.paymentLink ?? data?.paymentLink ?? null;
        if (paymentUrl) setPaymentLink(paymentUrl);
      } catch {
        // ignore
      }
    },
    [baseUrl, paymentLink]
  );

  useEffect(() => {
    imageOverridesRef.current = imageOverrides;
  }, [imageOverrides]);

  useEffect(() => {
    return () => {
      Object.values(imageOverridesRef.current).forEach((url) => {
        if (url.startsWith('blob:')) {
          URL.revokeObjectURL(url);
        }
      });
    };
  }, []);

  const getImageSrc = React.useCallback(
    (url?: string | null) => {
      if (!url) return null;
      return imageOverrides[url] ?? url;
    },
    [imageOverrides]
  );

  const matchCachedImage = React.useCallback(async (cache: Cache, url: string) => {
    const corsRequest = new Request(url, { mode: 'cors' });
    const cachedCors = await cache.match(corsRequest);
    if (cachedCors) return cachedCors;
    const noCorsRequest = new Request(url, { mode: 'no-cors' });
    return cache.match(noCorsRequest);
  }, []);

  const warmImageCache = React.useCallback(async (urls: string[]) => {
    if (typeof window === 'undefined' || !('caches' in window)) return;
    if (urls.length === 0) return;
    const cache = await caches.open(MENU_IMAGE_CACHE);
    await Promise.all(
      urls.map(async (url) => {
        if (!url) return;
        try {
          const existing = await matchCachedImage(cache, url);
          if (existing) return;
          try {
            await cache.add(new Request(url, { mode: 'cors' }));
          } catch {
            await cache.add(new Request(url, { mode: 'no-cors' }));
          }
        } catch {
          // ignore cache failures
        }
      })
    );
  }, [matchCachedImage]);

  const hydrateCachedImages = React.useCallback(
    async (urls: string[]) => {
      if (typeof window === 'undefined' || !('caches' in window)) return;
      if (urls.length === 0) return;
      const cache = await caches.open(MENU_IMAGE_CACHE);
      const overrides: Record<string, string> = {};

      await Promise.all(
        urls.map(async (url) => {
          if (!url || imageOverridesRef.current[url]) return;
          try {
            const match = await matchCachedImage(cache, url);
            if (!match) return;
            const blob = await match.blob();
            const objectUrl = URL.createObjectURL(blob);
            overrides[url] = objectUrl;
          } catch {
            // ignore invalid cached entries
          }
        })
      );

      if (Object.keys(overrides).length > 0) {
        setImageOverrides((prev) => ({ ...prev, ...overrides }));
        setLoadedImages((prev) => new Set([...prev, ...Object.values(overrides)]));
      }
    },
    [matchCachedImage]
  );

  const normalizeValue = (value: unknown, fallback: string) => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed || fallback;
    }
    if (value === null || value === undefined) return fallback;
    return String(value).trim() || fallback;
  };

  const normalizeId = (value: unknown) => {
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'number') return String(value);
    return '';
  };

  const normalizeGroupName = (value: unknown, fallback = 'Add-ons') => {
    if (typeof value === 'string' && value.trim()) return value.trim();
    return fallback;
  };

  const normalizeAddOnItem = (raw: any): MenuAddOnItem | null => {
    if (!raw || typeof raw !== 'object') return null;
    const id = normalizeId(raw.id ?? raw.$id);
    if (!id) return null;
    return {
      ...raw,
      id,
      name: typeof raw.name === 'string' ? raw.name : 'Add-on',
      price: raw.price ?? 0,
      outofstock: Boolean(raw.outofstock),
      sequence: typeof raw.sequence === 'number' ? raw.sequence : 0,
      addOnGroupId: normalizeId(raw.addOnGroupId ?? raw.add_on_group_id) || undefined,
    };
  };

  const normalizeAddOnGroup = (raw: any): MenuAddOnGroup | null => {
    if (!raw || typeof raw !== 'object') return null;
    const id = normalizeId(raw.id);
    if (!id) return null;
    const min = raw.minSelect ?? raw.minOptions;
    const max = raw.maxSelect ?? raw.maxOptions;
    const defaults = Array.isArray(raw.preselectedItems) ? raw.preselectedItems : [];
    const nestedItemsRaw = raw.addOnItems ?? raw.add_on_items ?? raw.items ?? [];
    const nestedItems = (Array.isArray(nestedItemsRaw) ? nestedItemsRaw : [])
      .map((item) => normalizeAddOnItem(item))
      .filter((item): item is MenuAddOnItem => Boolean(item))
      .filter((item) => !item.outofstock)
      .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));

    return {
      ...raw,
      id,
      groupName: normalizeGroupName(raw.groupName ?? raw.name),
      sequence: typeof raw.sequence === 'number' ? raw.sequence : 0,
      minSelect: typeof min === 'number' ? min : undefined,
      maxSelect: typeof max === 'number' ? max : undefined,
      preselectedItems: defaults.map((item: any) => normalizeId(item?.id ?? item?.$id ?? item)).filter(Boolean),
      required: typeof raw.required === 'boolean' ? raw.required : undefined,
      addOnItems: nestedItems,
    };
  };

  const normalizeItemsWithAddOns = (data: any, rawItemsInput: any[]): MenuItem[] => {
    const groupsSource =
      data?.addOnGroups ?? data?.addonGroups ?? data?.add_on_groups ?? data?.groups ?? [];
    const addOnItemsSource =
      data?.addOnItems ?? data?.addonItems ?? data?.add_on_items ?? data?.groupedAddOnItems ?? [];
    const groupsRaw = Array.isArray(groupsSource) ? groupsSource : Object.values(groupsSource ?? {});
    const addOnItemsRaw = Array.isArray(addOnItemsSource)
      ? addOnItemsSource
      : Object.values(addOnItemsSource ?? {}).flatMap((entry) =>
          Array.isArray(entry) ? entry : [entry]
        );

    const groups = groupsRaw
      .map((group) => normalizeAddOnGroup(group))
      .filter((group): group is MenuAddOnGroup => Boolean(group));

    const addOnItems = addOnItemsRaw
      .map((item) => normalizeAddOnItem(item))
      .filter((item): item is MenuAddOnItem => Boolean(item))
      .filter((item) => !item.outofstock);

    const itemsByGroup = new Map<string, MenuAddOnItem[]>();
    addOnItems.forEach((item) => {
      const groupId = normalizeId(item.addOnGroupId);
      if (!groupId) return;
      if (!itemsByGroup.has(groupId)) itemsByGroup.set(groupId, []);
      itemsByGroup.get(groupId)?.push(item);
    });

    const groupsById = new Map<string, MenuAddOnGroup>();
    groups.forEach((group) => {
      const groupId = normalizeId(group.id);
      if (!groupId) return;
      const catalogItems = [...(itemsByGroup.get(groupId) ?? []), ...(group.addOnItems ?? [])]
        .filter((entry, index, arr) => {
          const id = normalizeId(entry.id);
          if (!id) return false;
          return arr.findIndex((candidate) => normalizeId(candidate.id) === id) === index;
        })
        .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
      groupsById.set(groupId, {
        ...group,
        id: groupId,
        addOnItems: catalogItems,
      });
    });

    return rawItemsInput
      .filter((rawItem) => rawItem?.type !== 'add_on')
      .map((rawItem) => {
      const assignmentRaw = rawItem?.addOnGroupAssignments ?? rawItem?.addOnGroups ?? [];
      const assignments = (Array.isArray(assignmentRaw) ? assignmentRaw : [])
        .map((assignment: any, index: number): MenuAddOnGroupAssignment | null => {
          const groupId = normalizeId(
            assignment?.addOnGroupId ??
              assignment?.add_on_group_id ??
              assignment?.addOnGroup?.id ??
              assignment?.id
          );
          if (!groupId) return null;
          const catalog = groupsById.get(groupId);
          const nested = assignment?.addOnGroup ?? assignment;
          const resolvedGroup = normalizeAddOnGroup({
            ...catalog,
            ...nested,
            id: groupId,
            groupName: nested?.groupName ?? nested?.name ?? catalog?.groupName,
            minSelect: nested?.minSelect ?? nested?.minOptions ?? catalog?.minSelect,
            maxSelect: nested?.maxSelect ?? nested?.maxOptions ?? catalog?.maxSelect,
            addOnItems: nested?.addOnItems ?? nested?.add_on_items ?? nested?.items ??
              catalog?.addOnItems ?? itemsByGroup.get(groupId),
          });

          return {
            id: normalizeId(assignment?.id) || undefined,
            addOnGroupId: groupId,
            sequence:
              typeof assignment?.sequence === 'number' ? assignment.sequence : index,
            addOnGroup: resolvedGroup,
          };
        })
        .filter(
          (assignment): assignment is MenuAddOnGroupAssignment => Boolean(assignment)
        )
        .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));

      const addOnGroups = assignments
        .map((assignment) => assignment.addOnGroup)
        .filter((group): group is MenuAddOnGroup => Boolean(group))
        .map((group) => ({
          ...group,
          id: normalizeId(group.id),
          groupName: normalizeGroupName(group.groupName ?? group.name),
          addOnItems: (group.addOnItems ?? [])
            .filter((item) => !item.outofstock)
            .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0)),
        }));

      return {
        ...rawItem,
        category: normalizeValue(rawItem?.category, 'uncategorized'),
        menuType: normalizeValue(rawItem?.menuType, 'menu'),
        addOnGroupAssignments: assignments,
        addOnGroups,
      } as MenuItem;
      });
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      let data = event.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (!data || typeof data !== 'object') return;

      let preferences: any = null;
      if (data.type === 'menuPreferences') {
        preferences = data.preferences ?? data.menuPreferences ?? data.payload ?? data.value;
      } else if (data.menuPreferences) {
        preferences = data.menuPreferences;
      } else if (data.preferences && isMenuPreferences(data.preferences)) {
        preferences = data.preferences;
      } else if (isMenuPreferences(data)) {
        preferences = data;
      }

      if (isMenuPreferences(preferences)) {
        setPreviewPreferences(previous => mergeMenuPreferences(previous, preferences));
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  useEffect(() => {
    document.title = companyName ? `${companyName} Menu` : 'Menu';
  }, [companyName]);

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    const cacheKey = getMenuCacheKey(requestCompanyId, customerOrdersMode);
    if (hydratedCacheKeyRef.current === cacheKey) return;
    const cached = readMenuCache(cacheKey);
    if (!cached) return;

    hydratedCacheKeyRef.current = cacheKey;
    hasHydratedFromCacheRef.current = true;
    setMenuError(false);
    setIsLoading(false);
    setCompanyId(cached.companyId ?? requestCompanyId);
    setCompanyName(
      cached.companyName ??
        cached.company?.name ??
        cached.company?.companyName ??
        cached.company?.company_name ??
        null
    );
    companyDetailsRef.current = cached.company ?? null;
    setProducts(cached.items);
    setApiPreferences(cached.preferences);

    const cachedImageUrls = collectImageUrls(
      cached.items,
      cached.preferences
    );
    void hydrateCachedImages(cachedImageUrls);
  }, [requestCompanyId, customerOrdersMode, hydrateCachedImages]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const fetchProducts = async () => {
      // Set once the server answered: a failure after that is a menu problem, not the network
      // (5xx and network failures are reported by apiFetch).
      let answered = false;
      let reported = false;
      try {
        if (!hasHydratedFromCacheRef.current) {
          setIsLoading(true);
        }
        setMenuError(false);
        const companyIdOrSlug = encodeURIComponent(requestCompanyId ?? '');
        const path = `${baseUrl}/public/customer-menu/${companyIdOrSlug}`;
        const res = await apiFetch(path, { headers: { Accept: 'application/json' }, signal });
        answered = true;
        if (signal.aborted) return;
        if (!res.ok) {
          if (res.status === 404) {
            reported = true;
            logger.warn('Menu not found', { module: 'menu', operation: 'menu.load', errorCode: 'MENU_NOT_FOUND' });
          }
          throw new Error(`Failed to fetch products: ${res.status}`);
        }
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          reported = true;
          logger.warn('Menu response was not JSON', { module: 'menu', operation: 'menu.load', errorCode: 'MENU_INVALID_RESPONSE' });
          const bodyText = await res.text();
          throw new Error(`Expected JSON but received: ${bodyText.slice(0, 120)}...`);
        }
        const data = await res.json();
        const resolvedCompanyId = data?.company?.id ?? null;
        const name = cleanText(data?.company?.name ?? data?.companyName ?? data?.company_name) || null;
        const preferences: MenuPreferences | null = data?.prefrerences ?? data?.preferences ?? null;
        let orderPreferences: MenuPreferences | null = null;
        let orderPreferencesUnavailable = false;

        if (customerOrdersMode && companyIdOrSlug) {
          orderPreferencesUnavailable = true;
          const orderPrefsPath = `${baseUrl}/public/customer-orders/preferences/${companyIdOrSlug}`;
          try {
            const orderPrefsRes = await apiFetch(orderPrefsPath, {
              headers: { Accept: 'application/json' }, signal,
            });
            if (orderPrefsRes.ok) {
              const orderPrefsData = await orderPrefsRes.json();
              orderPreferences =
                orderPrefsData?.preferences ??
                orderPrefsData?.customerOrdersPreferences ??
                orderPrefsData?.prefrerences ??
                null;
              orderPreferencesUnavailable = false;
            } else {
              console.warn('Failed to fetch order preferences:', orderPrefsRes.status);
            }
          } catch (prefsError) {
            if (!signal.aborted) console.warn('Failed to fetch order preferences:', prefsError);
          }
        }

        if (signal.aborted) return;
        const cacheKey = getMenuCacheKey(requestCompanyId, customerOrdersMode);
        const cached = orderPreferencesUnavailable ? readMenuCache(cacheKey) : null;
        const mergedPreferences = cached?.preferences ?? mergeMenuPreferences(preferences, orderPreferences);
        const rawItems = Array.isArray(data)
          ? data
          : data?.items ?? data?.documents ?? data?.data ?? [];
        const items = normalizeItemsWithAddOns(data, rawItems);
        const resolvedId = resolvedCompanyId ?? requestCompanyId;
        setCompanyName(name);
        companyDetailsRef.current = data?.company ?? null;
        setCompanyId(resolvedId);
        setProducts(items);
        setApiPreferences(mergedPreferences);
        writeMenuCache(cacheKey, {
          version: MENU_CACHE_VERSION,
          cachedAt: new Date().toISOString(),
          companyId: resolvedId,
          companyName: name,
          company: data?.company ?? null,
          preferences: mergedPreferences,
          items,
        });
        void warmImageCache(collectImageUrls(items, mergedPreferences));
        trackMenuViewed(resolvedCompanyId);
      } catch (error) {
        if (signal.aborted) return;
        console.error('Failed to fetch products:', error);
        if (answered && !reported && !(error instanceof Error && error.message.startsWith('Failed to fetch products'))) {
          logger.captureException(error, { module: 'menu', operation: 'menu.load', errorCode: 'MENU_LOAD_FAILED' });
        }
        if (hasHydratedFromCacheRef.current) return;
        setMenuError(true);
        setProducts([]);
        setCompanyId(null);
      } finally {
        if (!signal.aborted) setIsLoading(false);
      }
    };
    void fetchProducts();
    return () => controller.abort();
  }, [baseUrl, trackMenuViewed, warmImageCache, requestCompanyId, customerOrdersMode]);

  const imageUrls = useMemo(
    () => collectImageUrls(products, menuPreferences),
    [products, menuPreferences]
  );

  useEffect(() => {
    if (imageUrls.length === 0) {
      return;
    }

    const preloadImage = (url: string) => {
      if (!url || url.startsWith('blob:')) {
        return Promise.resolve(url);
      }
      return new Promise((resolve) => {
        const img = new Image();
        img.src = url;
        img.onload = () => {
          setLoadedImages((prev) => new Set([...prev, url]));
          resolve(url);
        };
        img.onerror = () => {
          resolve(url);
        };
      });
    };

    Promise.all(imageUrls.map(preloadImage)).then(() => undefined);
    void warmImageCache(imageUrls);
    void hydrateCachedImages(imageUrls);
  }, [imageUrls, warmImageCache, hydrateCachedImages]);

  useEffect(() => {
    if (!customerOrdersMode || !orderId) return;
    if (orderStage === 'menu' && hasOngoingOrder) {
      const timer = window.setInterval(() => void fetchOrderStatus(orderId), 15000);
      return () => window.clearInterval(timer);
    }
    if (orderStage !== 'status' && orderStage !== 'success') return;
    void fetchOrderStatus(orderId);
    const interval = window.setInterval(() => {
      void fetchOrderStatus(orderId);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [customerOrdersMode, orderStage, orderId, fetchOrderStatus, hasOngoingOrder]);

  useEffect(() => {
    if (!customerOrdersMode || orderStage !== 'status' || !orderId) return;
    void fetchOrderInfo(orderId);
  }, [customerOrdersMode, orderStage, orderId, fetchOrderInfo]);

  const closeDetailOverlay = () => {
    setDetailVisible(false);
    setImageViewerVisible(false);
    setEditingItem(null);
    setSelectedProduct(null);
    setSelectedVariant(null);
  };

  const openProductDetail = (product: MenuItem) => {
    const productId = (product as any)?.$id ?? (product as any)?.id;
    setSelectedProduct(product);
    setDetailVisible(true);
    trackItemViewed(productId);
    const firstVariant = product.options?.[0]?.variant;
    setSelectedVariant(firstVariant || null);
  };

  const handleAddToOrder = (draft: OrderItemDraft, origin?: DOMRect) => {
    orderActions.addItem(draft);
    if (!draft.id) setJustAdded({ name: draft.name, origin });
  };

  const getCategoryTabClasses = (isActive: boolean) => {
    const base = 'shrink-0 whitespace-nowrap motion-safe:transition-colors';
    if (paperView) return `${base} px-2 py-1 border-b-2 text-gray-700 dark:text-gray-200 ${isActive ? 'menu-accent-border font-bold' : 'border-transparent'}`;
    return `${base} px-4 py-2 rounded-full ${isActive ? 'menu-selected' : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`;
  };

  useEffect(() => {
    if (!detailVisible || customerOrdersMode) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDetailVisible(false);
        setSelectedProduct(null);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [detailVisible, customerOrdersMode]);

  const resolvedLogoUrl = getImageSrc(logoUrl);
  const resolvedCoverPhotoUrl = getImageSrc(coverPhotoUrl);
  const resolvedSelectedProductImage = getImageSrc(selectedProduct?.image ?? null);
  const galleryGroup = categoryGroups.find(group => group.id === selectedGalleryId);
  const selectedGallery = galleryGroup?.images?.length
    ? { name: galleryGroup.name, images: galleryGroup.images } : null;
  const activeGalleryIndex = Math.min(galleryImageIndex, (selectedGallery?.images.length ?? 1) - 1);
  const resolvedGalleryImage = selectedGallery
    ? getImageSrc(selectedGallery.images[activeGalleryIndex])
    : null;
  const openGallery = (group: CategoryGroup) => {
    if (!group.images?.length) return;
    setGalleryImageViewerVisible(false);
    setSelectedGalleryId(group.id);
    setGalleryImageIndex(0);
  };

  return (
    <div
      className={`min-h-screen flex flex-col ${darkMode ? 'dark' : ''} ${customerOrdersMode
        ? 'order-flow'
        : (darkMode ? 'bg-gray-900 ' : 'bg-gray-50 ') + (paperView ? 'font-caudex' : '')}`}
      data-paper={paperView ? '' : undefined}
      style={{ '--brand-color': color, '--brand-foreground': foreground } as React.CSSProperties}
    >
      {isLoading && (
        <div className="fixed inset-0 bg-white dark:bg-gray-800 z-50 flex items-center justify-center">
          <div className="text-center">
            <div
              className="w-16 h-16 border-4 border-t-transparent rounded-full motion-safe:animate-spin mb-4"
              style={{ borderColor: color, borderTopColor: 'transparent' }}
            ></div>
          </div>
        </div>
      )}

      {!customerOrdersMode && resolvedSelectedProductImage && imageViewerVisible && (
        <ImageViewer
          src={resolvedSelectedProductImage}
          label={`Photo of ${selectedProduct?.name || 'item'}`}
          onClose={() => setImageViewerVisible(false)}
        />
      )}

      {customerOrdersMode ? !isLoading && (
        <OrderMenu
          companyName={companyName}
          logo={resolvedLogoUrl}
          cover={resolvedCoverPhotoUrl}
          products={products}
          categories={menuCategories}
          groups={categoryGroups}
          selected={selectedCategory}
          dispatchOptions={dispatchOptions}
          paperView={paperView}
          expandOptions={expandOptions}
          showPriceRange={showPriceRange}
          menuError={menuError}
          items={orderState.items}
          onAdd={canOrder && !hasOngoingOrder ? handleAddToOrder : undefined}
          onSelect={openProductDetail}
          onGallery={openGallery}
          onCategory={id => { setSelectedCategory(id); scrollToCategoryHeader(id); }}
          categoryButtons={categoryButtonRefs}
          categoryHeaders={categoryHeaderRefs}
          resolveImage={getImageSrc}
        />
      ) : (
      <>
      <MenuBrand name={companyName} logo={resolvedLogoUrl} cover={resolvedCoverPhotoUrl} />

      <div
        className={`${paperView ? 'bg-orange-50' : 'bg-gray-50'} dark:bg-gray-800 sticky top-0 z-10 shadow-sm `}
      >
        {(categoryGroups.length > 1 || categoryGroups.some(group => group.type === 'gallery')) && (
          <div className="flex flex-nowrap max-w-4xl mx-auto overflow-x-auto text-gray-600 dark:text-gray-300 space-x-3 text-xs uppercase px-4 pt-3 pb-1 font-semibold tracking-wide scrollbar-hide">
            {categoryGroups.map((group) => {
              const isGroupActive =
                group.categories.includes(selectedCategory) || selectedGalleryId === group.id;
              return (
                <button
                  type="button"
                  key={group.id}
                  aria-current={isGroupActive || undefined}
                  onClick={() => {
                    if (group.type === 'gallery' && group.images) {
                      openGallery(group);
                    } else {
                      const firstCategory = group.categories[0];
                      setSelectedCategory(firstCategory);
                      setSelectedGalleryId(null);
                      categoryButtonRefs.current[firstCategory]?.scrollIntoView({
                        behavior: scrollBehavior,
                        inline: 'center',
                        block: 'nearest',
                      });
                      scrollToCategoryHeader(firstCategory);
                    }
                  }}
                  className={`shrink-0 whitespace-nowrap rounded-md px-2 py-1 ${isGroupActive ? 'menu-selected' : 'hover:bg-gray-200 dark:hover:bg-gray-700'}`}
                >
                  {group.name}
                </button>
              );
            })}
          </div>
        )}
        <div
          className={`flex max-w-4xl mx-auto overflow-x-auto  space-x-3 scrollbar-hide ${
            paperView ? 'px-4 pt-3' : 'p-4'
          }`}
        >
          {menuCategories.map((category) => {
            const isActive = selectedCategory === category.id;
            return (
              <button
                key={category.id}
                ref={(el) => (categoryButtonRefs.current[category.id] = el)}
                onClick={() => {
                  setSelectedCategory(category.id);
                  categoryButtonRefs.current[category.id]?.scrollIntoView({
                    behavior: scrollBehavior,
                    inline: 'center',
                    block: 'nearest',
                  });
                  scrollToCategoryHeader(category.id);
                }}
                className={getCategoryTabClasses(isActive)}
                aria-current={isActive || undefined}
              >
                <span className="font-medium">{category.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className={`${paperView ? 'bg-orange-50/25 px-8 py-4' : 'bg-white p-4'} dark:bg-gray-900 md:px-8 flex-1`}>
        <div
          className={
            paperView
              ? 'max-w-3xl mx-auto min-h-[600px] space-y-10'
              : 'grid grid-cols-1 md:grid-cols-2 max-w-4xl gap-4 mx-auto min-h-[600px]'
          }
        >
          {menuError && !isLoading && (
            <div className="text-center text-gray-600 dark:text-gray-400 font-semibold py-12">
              Menu not Found
            </div>
          )}
          {menuCategories
            .filter((cat) => cat.id !== 'all')
            .map((category) => {
              const categoryProducts = products.filter((p) => p.category === category.id);
              if (categoryProducts.length === 0) return null;
              return (
                <div key={category.id} className="menu-catalog-section mt-6">
                  <h2
                    ref={(el) => (categoryHeaderRefs.current[category.id] = el)}
                    className={`${
                      paperView
                        ? 'font-italiana text-5xl tracking-wide text-gray-800 dark:text-gray-100 mb-2'
                        : 'text-xl font-extrabold text-gray-700 dark:text-gray-200 mb-4'
                    } px-1 border-b dark:border-gray-700 pb-1`}
                  >
                    {category.name}
                  </h2>
                  {categoryProducts.map((product) =>
                    paperView ? (
                      <ProductLine
                        key={product.$id ?? product.id}
                        product={product}
                        expandOptions={expandOptions}
                        showPriceRange={showPriceRange}
                        paperView={paperView}
                        onSelect={openProductDetail}
                      />
                    ) : (
                      <ProductCard
                        key={product.$id ?? product.id}
                        product={product}
                        imageSrc={getImageSrc(product.image)}
                        expandOptions={expandOptions}
                        showPriceRange={showPriceRange}
                        paperView={paperView}
                        loadedImages={loadedImages}
                        onSelect={openProductDetail}
                      />
                    )
                  )}
                </div>
              );
            })}
        </div>
      </div>

      </>
      )}

      {isDev && (
        <div className={customerOrdersMode ? 'self-center justify-items-center' : 'justify-items-end fixed bottom-5 right-5 z-40'}>
          {settingsOpen && (
            <div className="mb-3 w-64 rounded-xl shadow-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 text-sm text-gray-700 dark:text-gray-200">
              <div className="space-y-3">
                <label className="flex items-center justify-between">
                  <span>paperView</span>
                  <input
                    type="checkbox"
                    checked={paperView}
                    onChange={(e) => setPreviewPreferences(prev => ({ ...prev, paperView: e.target.checked }))}
                    className="h-4 w-4 accent-amber-600"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>expandOptions</span>
                  <input
                    type="checkbox"
                    checked={expandOptions}
                    onChange={(e) => setPreviewPreferences(prev => ({ ...prev, expandOptions: e.target.checked }))}
                    className="h-4 w-4 accent-amber-600"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>showPriceRange</span>
                  <input
                    type="checkbox"
                    checked={showPriceRange}
                    onChange={(e) => setPreviewPreferences(prev => ({ ...prev, showPriceRange: e.target.checked }))}
                    className="h-4 w-4 accent-amber-600"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>darkMode</span>
                  <input
                    type="checkbox"
                    checked={darkMode}
                    onChange={(e) => setPreviewPreferences(prev => ({ ...prev, darkMode: e.target.checked }))}
                    className="h-4 w-4 accent-amber-600"
                  />
                </label>
              </div>
            </div>
          )}
          <button
            type="button"
            aria-label="Menu settings"
            onClick={() => setSettingsOpen((prev) => !prev)}
            className="w-12 h-12 rounded-full shadow-lg bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700 flex items-center justify-center hover:shadow-xl transition"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      )}

      <ProductDetailOverlay
        isOpen={detailVisible}
        product={selectedProduct}
        editingItem={editingItem}
        imageSrc={resolvedSelectedProductImage}
        selectedVariant={selectedVariant}
        onVariantChange={setSelectedVariant}
        onClose={closeDetailOverlay}
        onOpenImageViewer={() => setImageViewerVisible(true)}
        customerOrdersMode={customerOrdersMode}
        onAddToOrder={canOrder && !hasOngoingOrder ? handleAddToOrder : undefined}
        orderingUnavailable={!canOrder}
        paperView={paperView}
      />

      {selectedGallery && resolvedGalleryImage && galleryImageViewerVisible && (
        <ImageViewer
          src={resolvedGalleryImage}
          label={`${selectedGallery.name}, photo ${activeGalleryIndex + 1}`}
          onClose={() => setGalleryImageViewerVisible(false)}
        />
      )}

      <GalleryModal
        gallery={selectedGallery}
        imageIndex={activeGalleryIndex}
        onIndexChange={setGalleryImageIndex}
        onClose={() => { setGalleryImageViewerVisible(false); setSelectedGalleryId(null); }}
        onOpenViewer={() => setGalleryImageViewerVisible(true)}
        resolveImage={getImageSrc}
      />

      {customerOrdersMode && orderStage === 'menu' && (
        <OrderFloatingButton
          totalItems={orderItemsCount}
          totalPrice={orderTotal}
          onClick={() => {
            setJustAdded(null);
            setOrderStage(hasOngoingOrder ? 'status' : 'summary');
          }}
          added={justAdded}
          statusLabel={hasOngoingOrder ? getOrderProgress(ongoingStatus, statusData?.dispatchType).title : null}
        />
      )}

      {customerOrdersMode && (
        <>
          {orderStage === 'summary' && (
            <OrderSummaryPanel
              returning={previousStage === 'details'}
              items={orderState.items}
              totalPrice={orderTotal}
              issues={bagIssues}
              canCheckout={canOrder}
              onClose={() => setOrderStage('menu')}
              onCheckout={() => setOrderStage('details')}
              onEdit={item => {
                const product = products.find(p => productKey(p) === item.productId);
                if (!product) return;
                setEditingItem(item);
                openProductDetail(product);
              }}
              onUpdateQuantity={orderActions.updateItemQuantity}
              onRemove={orderActions.removeItem}
              onRestore={orderActions.restoreItem}
            />
          )}
          {orderStage === 'details' && (
            <OrderDetailsPanel
              customer={orderState.customer}
              items={orderState.items}
              totalPrice={orderTotal}
              dispatchOptions={dispatchOptions}
              pickupAddress={cleanText(menuPreferences.resturantAddress) || cleanText(companyDetailsRef.current?.address)}
              onUpdateCustomer={orderActions.updateCustomer}
              onBack={() => setOrderStage('summary')}
              onClose={() => setOrderStage('menu')}
              onSendOrder={handleSubmitOrder}
              isSubmitting={isSubmittingOrder}
              submitError={submitError}
            />
          )}
          {(orderStage === 'success' || orderStage === 'status') && (
            <OrderStatusPanel
              order={statusData}
              placedBy={orderStage === 'success' ? orderState.customer.name : null}
              isLoading={isStatusLoading}
              failed={Boolean(statusError)}
              paymentLink={paymentLink}
              statusLink={statusLink}
              phone={contactPhone}
              brand={color}
              dark={darkMode}
              onPay={handleOpenPayment}
              onClose={() => setOrderStage('menu')}
              onRefresh={() => {
                if (orderId) void fetchOrderStatus(orderId);
              }}
            />
          )}
        </>
      )}

      {(footerText || dialNumber) && (
        <footer className={`text-center text-sm whitespace-pre-line break-words p-6 ${customerOrdersMode ? 'order-muted' : 'text-gray-600 dark:text-gray-300'}`}>
          {footerText && <p>{footerText}</p>}
          {dialNumber && <a className="inline-block py-2 underline underline-offset-4" href={`tel:${dialNumber}`}>{contactPhone}</a>}
        </footer>
      )}
    </div>
  );
}
