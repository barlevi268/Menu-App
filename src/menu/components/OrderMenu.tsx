import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Bike, ChevronRight, Coffee, Cookie, Plus, Search, ShoppingBag, SlidersHorizontal, Store, Utensils, X } from 'lucide-react';
import type { CategoryGroup, MenuCategory, MenuItem, OrderItem, OrderItemDraft } from '../types';
import { buildDisplayPrice, formatPrice, getRowBasePrice, parsePriceValue } from '../utils/pricing';
import { productKey } from '../utils/bag';
import type { DispatchOption } from './OrderDetailsPanel';
import MenuBrand from './MenuBrand';
import './OrderMenu.css';

type Props = {
  companyName: string | null;
  logo: string | null;
  cover: string | null;
  products: MenuItem[];
  categories: MenuCategory[];
  groups: CategoryGroup[];
  selected: string;
  dispatchOptions: DispatchOption[];
  paperView: boolean;
  expandOptions: boolean;
  showPriceRange: boolean;
  menuError: boolean;
  items: OrderItem[];
  onAdd?: (draft: OrderItemDraft, origin: DOMRect) => void;
  onSelect: (product: MenuItem) => void;
  onGallery: (group: CategoryGroup) => void;
  onCategory: (id: string) => void;
  categoryButtons: MutableRefObject<Record<string, HTMLButtonElement | null>>;
  categoryHeaders: MutableRefObject<Record<string, HTMLHeadingElement | null>>;
  resolveImage: (url?: string | null) => string | null | undefined;
};

const groupIcons: Record<string, typeof Coffee> = {
  drinks: Coffee, food: Utensils, sweets: Cookie, retail: ShoppingBag,
};

const searchable = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function OrderMenu({
  companyName, logo, cover, products, categories, groups, selected, dispatchOptions,
  paperView, expandOptions, showPriceRange, menuError, items, onAdd, onSelect,
  onGallery, onCategory, categoryButtons, categoryHeaders, resolveImage,
}: Props) {
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLButtonElement>(null);
  const banner = useRef<HTMLElement>(null);
  const groupBar = useRef<HTMLDivElement>(null);
  const activeGroup = groups.find(group => group.categories.includes(selected));
  const term = searchable(query.trim());

  useEffect(() => {
    const bar = groupBar.current;
    const active = bar?.querySelector<HTMLElement>('[aria-current]');
    if (!active || !bar) return;
    bar.scrollLeft = active.offsetLeft - (bar.clientWidth - active.offsetWidth) / 2;
  }, [activeGroup, searching]);

  const clearSearch = () => {
    if (term) scrollToResults();
    setQuery('');
    setSearching(false);
    requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }));
  };
  const scrollToResults = () => {
    if (banner.current && banner.current.getBoundingClientRect().bottom <= 0) {
      window.scrollTo({ top: banner.current.offsetHeight });
    }
  };

  const results = term ? products.filter(product =>
    searchable([product.name, product.description, product.category].join(' ')).includes(term)
  ).sort((a, b) => {
    const rank = (item: MenuItem) => {
      const name = searchable(item.name?.trim() ?? '');
      return name === term ? 0 : name.startsWith(term) ? 1 : name.includes(term) ? 2 : 3;
    };
    return rank(a) - rank(b);
  }) : [];

  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.productId, (counts.get(item.productId) ?? 0) + item.quantity);

  const renderProduct = (product: MenuItem) => {
    const id = productKey(product);
    const count = counts.get(id) ?? 0;
    const customizable = Boolean(product.options?.length || product.addOnGroups?.length);
    const name = product.name?.trim() || 'Item';
    const photo = resolveImage(product.image);
    const expanded = expandOptions && Boolean(product.options?.length);
    const price = buildDisplayPrice(product, { showPriceRange });
    const soldOut = product.outofstock;
    const canAdd = onAdd && !product.dynamicPrice;
    const add = (button: HTMLButtonElement) => {
      if (!onAdd || customizable) return onSelect(product);
      onAdd({ productId: id, name, image: product.image, unitPrice: getRowBasePrice(product), quantity: 1 },
        button.getBoundingClientRect());
    };

    return (
      <div className="order-product" key={id}>
        <button type="button" className="order-product-info" onClick={() => onSelect(product)}>
          {photo && <img alt="" src={photo} loading="lazy" onError={e => { e.currentTarget.hidden = true; }} />}
          <span className="flex-1 min-w-0">
            <span className="order-product-title">{name}</span>
            {count > 0 && <span className="order-in-bag" key={count}>{count} in bag</span>}
            {product.description && <span className="block text-sm mt-1 order-muted">{product.description}</span>}
            {expanded && product.options?.map((opt, index) => (
              <span className="flex gap-2 justify-between mt-1 text-sm order-muted" key={index}>
                <span>{[opt.variant, opt.name].filter(Boolean).join(' · ')}</span>
                <span>{formatPrice(opt.price == null ? getRowBasePrice(product) : parsePriceValue(opt.price))}</span>
              </span>
            ))}
            {!soldOut && !expanded && !price && <span className="block text-sm order-muted">See options</span>}
          </span>
          {soldOut ? <span className="order-sold-out">Sold out</span> :
            !expanded && price && <span className="order-product-price">{price}</span>}
        </button>
        {!soldOut && canAdd && (
          <button type="button" className="order-quick"
            aria-label={customizable ? `Customize ${name}` : `Add ${name} to bag`} onClick={e => add(e.currentTarget)}>
            {customizable ? <SlidersHorizontal size={18} /> : <Plus size={20} strokeWidth={2.4} />}
          </button>
        )}
        {!soldOut && !canAdd && <ChevronRight className="shrink-0" size={18} />}
      </div>
    );
  };

  return (
    <>
      <MenuBrand headerRef={banner} name={companyName} logo={logo} cover={cover}>
        {dispatchOptions.length > 0 ? (
          <ul className="order-fulfillment" aria-label="Order methods">
            {dispatchOptions.map(option => {
              const Icon = option.requiresAddress ? Bike : option.key.toLowerCase() === 'pickup' ? Store : Utensils;
              return <li key={option.key}><Icon size={16} aria-hidden />{option.label}</li>;
            })}
          </ul>
        ) : <p className="mt-2 text-sm font-medium">Online ordering is unavailable</p>}
      </MenuBrand>
      {!menuError && (products.length > 0 || groups.some(group => group.type === 'gallery')) && (
        <nav className="order-nav" aria-label="Menu categories">
          <div className="order-width">
            {searching ? (
              <div className="order-search" role="search">
                <Search size={20} />
                <input type="search" className="flex-1 min-w-0 bg-transparent" placeholder="Search the menu"
                  aria-label="Search the menu" value={query} autoFocus
                  onKeyDown={e => { if (e.key === 'Escape') clearSearch(); }}
                  onChange={e => { scrollToResults(); setQuery(e.target.value); }} />
                <button type="button" onClick={clearSearch} aria-label="Close search" className="order-icon"><X size={18} /></button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <div className="order-groups" ref={groupBar}>
                  {groups.length > 1 || groups.some(group => group.type === 'gallery') ? groups.map(group => {
                    const Icon = groupIcons[group.name.toLowerCase()];
                    return (
                      <button key={group.id} type="button" aria-current={activeGroup === group || undefined}
                        onClick={() => group.type === 'gallery' ? onGallery(group) : onCategory(group.categories[0])}>
                        {Icon && <Icon size={17} aria-hidden />} {group.name}
                      </button>
                    );
                  }) : <span className="text-lg font-semibold">Menu</span>}
                </div>
                {products.length > 0 && <button type="button" ref={searchRef} aria-label="Search the menu" className="order-search-toggle"
                  onClick={() => setSearching(true)}>
                  <Search size={19} /><span>Search the menu</span>
                </button>}
              </div>
            )}
            {!term && categories.length > 0 && (
              <div className="order-categories">
                {categories.map(category => (
                  <button key={category.id} type="button" aria-current={selected === category.id || undefined}
                    ref={el => { categoryButtons.current[category.id] = el; }}
                    onClick={() => onCategory(category.id)}>{category.name}</button>
                ))}
              </div>
            )}
          </div>
        </nav>
      )}
      <main className={`order-width order-menu ${paperView ? 'paper-list' : 'card-list'}`}>
        {menuError || (products.length === 0 && !groups.some(group => group.type === 'gallery')) ? (
          <div className="text-center max-w-xs my-14 mx-auto space-y-5">
            <h2 className="order-heading">{menuError ? 'We couldn’t load the menu' : 'No items available yet'}</h2>
            <button type="button" className="order-secondary" onClick={() => window.location.reload()}>Try again</button>
          </div>
        ) : term ? (
          <>
            <h2 className="order-heading" role="status">{results.length === 0 ? 'No matches' :
              `${results.length} ${results.length === 1 ? 'result' : 'results'}`}</h2>
            <div className="order-grid">{results.map(renderProduct)}</div>
            {!results.length && <button className="order-text-action" type="button" onClick={clearSearch}>Show the full menu</button>}
          </>
        ) : categories.map(category => {
          const categoryItems = products.filter(product => product.category === category.id);
          if (!categoryItems.length) return null;
          return (
            <section key={category.id}>
              <h2 className="order-heading" ref={el => { categoryHeaders.current[category.id] = el; }}>
                {category.name}
              </h2>
              <div className="order-grid">{categoryItems.map(renderProduct)}</div>
            </section>
          );
        })}
      </main>
    </>
  );
}
