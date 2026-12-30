import { useRef, useState } from 'react';
import { CheckCircle2, CheckSquare2, Circle, Snowflake, Square, Sun, X, ZoomIn } from 'lucide-react';
import type { MenuItem, MenuItemOption, OrderItem, OrderItemDraft } from '../types';
import { productKey } from '../utils/bag';
import { buildDisplayPrice, formatPrice, getOptionPrice, getRowBasePrice, parsePriceValue } from '../utils/pricing';
import ImageViewer from './ImageViewer';
import OrderSheet, { QuantityControl } from './OrderSheet';
import './CustomizeItem.css';

type CustomizeItemProps = {
  product: MenuItem;
  imageSrc: string | null;
  orderingUnavailable?: boolean;
  editingItem?: OrderItem | null;
  onClose: () => void;
  onAddToOrder?: (draft: OrderItemDraft) => void;
};

const getGroups = (product: MenuItem) =>
  (product.addOnGroups ?? []).flatMap((group) => {
    const id = group.id;
    if (!id) return [];
    const name = group.groupName || group.name || 'Extras';
    const min = Math.max(group.required ? 1 : 0, group.minSelect ?? 0);
    const max = group.maxSelect && group.maxSelect > 0 ? group.maxSelect : undefined;
    const items = (group.addOnItems ?? []).flatMap((item) => {
      const itemId = item.id ?? item.$id;
      if (!itemId || item.outofstock) return [];
      return [{
        groupId: id,
        groupName: name,
        itemId,
        itemName: item.name || 'Extra',
        price: parsePriceValue(item.price),
      }];
    });
    if (!min && !items.length) return [];
    return [{ id, name, min, max, items, defaults: group.preselectedItems ?? [] }];
  });

type Group = ReturnType<typeof getGroups>[number];

function selectionHint({ min, max }: Group) {
  if (!min) return max ? `Optional · Up to ${max}` : 'Optional';
  if (min === max) return `Choose ${min}`;
  return max ? `Choose ${min}–${max}` : `Choose at least ${min}`;
}

type ChoiceProps = {
  name: string;
  label: string;
  price?: string;
  checked: boolean;
  onChange: () => void;
  multiple?: boolean;
  disabled?: boolean;
};

function Choice({ name, label, price, checked, onChange, multiple, disabled }: ChoiceProps) {
  const Indicator = multiple ? (checked ? CheckSquare2 : Square) : (checked ? CheckCircle2 : Circle);
  const Icon = /^hot$/i.test(label) ? Sun : /^iced?$/i.test(label) ? Snowflake : null;
  return (
    <label className="item-choice">
      <input
        type={multiple ? 'checkbox' : 'radio'}
        className="sr-only"
        name={name}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
      />
      <span className="item-choice-label">
        {Icon && <Icon size={19} aria-hidden="true" />}
        <span className="flex flex-wrap items-center gap-x-3 flex-1">
          <span className="flex-1">{label}</span>
          {price && <span className="order-muted font-medium tabular-nums whitespace-nowrap">{price}</span>}
        </span>
        <Indicator size={19} aria-hidden="true" />
      </span>
    </label>
  );
}

export default function CustomizeItem({
  product, imageSrc, editingItem, onClose, onAddToOrder, orderingUnavailable,
}: CustomizeItemProps) {
  const name = product.name?.trim() || 'Item';
  const options = product.options ?? [];
  const variants = [...new Set(options.map((option) => option.variant || null))];
  const groups = getGroups(product);
  const [quantity, setQuantity] = useState(editingItem?.quantity ?? 1);
  const [note, setNote] = useState(editingItem?.note ?? '');
  const [optionIndex, setOptionIndex] = useState(() => {
    if (!editingItem) return 0;
    const index = options.findIndex((option) =>
      (option.variant || null) === (editingItem.variant || null) &&
      (option.name || null) === (editingItem.optionName || null)
    );
    return Math.max(index, 0);
  });
  const [choices, setChoices] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(groups.map((group) => {
      const ids = group.items.map((item) => item.itemId).filter((id) =>
        editingItem
          ? editingItem.selectedAddOns?.some((entry) => entry.groupId === group.id && entry.itemId === id)
          : group.defaults.includes(id)
      );
      return [group.id, ids.slice(0, group.max)];
    }))
  );
  const [attempted, setAttempted] = useState(false);
  const groupRefs = useRef<Record<string, HTMLFieldSetElement | null>>({});
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const hasImage = imageSrc && imageSrc !== failedImage;
  const selectedOption = options[optionIndex] ?? options[0];
  const currentVariant = selectedOption?.variant || null;
  const priceOf = (option?: MenuItemOption) =>
    option?.price == null ? getRowBasePrice(product) : getOptionPrice(option);

  const selectedAddOns = groups.flatMap((group) =>
    group.items.filter((item) => choices[group.id]?.includes(item.itemId))
  );
  const unitPrice = selectedAddOns.reduce((total, item) => total + item.price, priceOf(selectedOption));
  const unavailable = groups.find(({ min, max, items }) => min > items.length || (max && min > max));
  let blockedReason: string | null = null;
  if (product.outofstock) blockedReason = 'This item is sold out right now.';
  else if (product.dynamicPrice) blockedReason = 'The price of this item varies. Please ask our staff to order it.';
  else if (orderingUnavailable) blockedReason = 'Online ordering is currently unavailable.';
  else if (!onAddToOrder) blockedReason = 'You can order again when your current order is complete.';
  else if (unavailable) blockedReason = `${unavailable.name} is unavailable right now.`;

  const selectVariant = (variant: string | null) => {
    // Keep the chosen option when switching sizes if the new size offers it.
    const inVariant = (option: MenuItemOption) => (option.variant || null) === variant;
    const match = options.findIndex((option) => inVariant(option) && option.name === selectedOption?.name);
    setOptionIndex(match >= 0 ? match : options.findIndex(inVariant));
  };

  const toggleExtra = (group: Group, itemId: string) => {
    const current = choices[group.id] ?? [];
    const next = current.includes(itemId)
      ? current.filter((id) => id !== itemId)
      : group.max === 1 ? [itemId] : [...current, itemId];
    setChoices({ ...choices, [group.id]: next });
  };

  const saveItem = () => {
    if (!onAddToOrder || blockedReason) return;
    const missing = groups.find((group) => (choices[group.id]?.length ?? 0) < group.min);
    if (missing) {
      setAttempted(true);
      groupRefs.current[missing.id]?.focus();
      return;
    }
    onAddToOrder({
      id: editingItem?.id,
      productId: productKey(product),
      name,
      image: product.image ?? null,
      variant: currentVariant,
      optionName: selectedOption?.name ?? null,
      selectedAddOns,
      note: note.trim(),
      quantity,
      unitPrice,
    });
    onClose();
  };

  const footer = blockedReason ? (
    <div className="space-y-3 text-center">
      <p role="status">{blockedReason}</p>
      <button type="button" className="order-secondary" onClick={onClose}>
        {editingItem ? 'Back to bag' : 'Back to menu'}
      </button>
    </div>
  ) : (
    <div className="flex items-center gap-3">
      <QuantityControl name={name} quantity={quantity} onChange={setQuantity} />
      <button type="button" className="order-primary item-submit" onClick={saveItem}>
        <span>{editingItem ? 'Save changes' : 'Add to bag'}</span>
        <span aria-live="polite" className="tabular-nums">
          <span className="order-value" key={quantity * unitPrice}>{formatPrice(quantity * unitPrice)}</span>
        </span>
      </button>
    </div>
  );

  const closeButton = (
    <button type="button" className="order-icon" aria-label="Close" onClick={onClose}>
      <X size={21} />
    </button>
  );

  return (
    <OrderSheet title={name} className="customize-item" hideHeader onClose={onClose} footer={footer}>
      {hasImage && (
        <div className="item-photo">
          <div className="absolute right-4 top-4 z-10">{closeButton}</div>
          <button
            type="button"
            className="block w-full cursor-zoom-in"
            aria-label={`Enlarge photo of ${name}`}
            onClick={() => setViewerOpen(true)}
          >
            <img src={imageSrc} alt="" onError={() => setFailedImage(imageSrc)} />
            <ZoomIn size={32} aria-hidden="true" className="absolute left-4 bottom-4 rounded-full bg-black/50 p-1.5 text-white" />
          </button>
          {viewerOpen && (
            <ImageViewer src={imageSrc} label={`Photo of ${name}`} onClose={() => setViewerOpen(false)} />
          )}
        </div>
      )}

      <div className="space-y-5">
        <div>
          <div className="flex items-start gap-3">
            <h2 className="order-heading flex-1">{name}</h2>
            {!hasImage && closeButton}
          </div>
          {variants.length === 1 && currentVariant && <p className="font-semibold">{currentVariant}</p>}
          {product.description && <p className="order-muted text-sm mt-1">{product.description}</p>}
          {!options.length && <p className="mt-2 font-semibold">{buildDisplayPrice(product)}</p>}
        </div>

        {variants.length > 1 && (
          <fieldset>
            <legend>
              {variants.every((variant) => variant && /\d\s*(oz|ml|cl|l|g|kg)$/i.test(variant))
                ? 'Pick a size' : 'Choose a type'}
            </legend>
            <div className="item-options">
              {variants.map((variant, index) => (
                <Choice
                  key={index}
                  name="item-variant"
                  label={variant || 'Standard'}
                  checked={currentVariant === variant}
                  onChange={() => selectVariant(variant)}
                />
              ))}
            </div>
          </fieldset>
        )}

        {options.length > 0 && (
          <fieldset>
            <legend>How would you like it?</legend>
            <div className="item-options">
              {options.map((option, index) => (option.variant || null) === currentVariant && (
                <Choice
                  key={index}
                  name="item-option"
                  label={option.name || `Option ${index + 1}`}
                  price={formatPrice(priceOf(option))}
                  checked={option === selectedOption}
                  onChange={() => setOptionIndex(index)}
                />
              ))}
            </div>
          </fieldset>
        )}

        {groups.map((group) => {
          if (group === unavailable) return null;
          const selected = choices[group.id] ?? [];
          const needed = group.min - selected.length;
          const invalid = attempted && needed > 0;
          const full = group.max !== undefined && group.max > 1 && selected.length >= group.max;
          return (
            <fieldset
              key={group.id}
              tabIndex={-1}
              ref={(el) => { groupRefs.current[group.id] = el; }}
              aria-invalid={invalid}
              aria-describedby={invalid ? `extra-error-${group.id}` : undefined}
            >
              <legend>
                <span className="flex items-baseline justify-between flex-wrap gap-x-3">
                  <span>{group.name}</span>
                  <span className="order-muted text-sm font-normal">
                    {full ? `${selected.length} of ${group.max} selected` : selectionHint(group)}
                  </span>
                </span>
              </legend>
              {invalid && (
                <p className="order-error mb-2" id={`extra-error-${group.id}`} role="alert">
                  Please choose {needed} more to continue.
                </p>
              )}
              <div className="grid gap-2">
                {group.items.map((item) => {
                  const checked = selected.includes(item.itemId);
                  return (
                    <Choice
                      key={item.itemId}
                      name={`extra-${group.id}`}
                      label={item.itemName}
                      price={item.price ? `${item.price > 0 ? '+' : ''}${formatPrice(item.price)}` : undefined}
                      multiple={group.max !== 1 || group.min === 0}
                      checked={checked}
                      disabled={full && !checked}
                      onChange={() => toggleExtra(group, item.itemId)}
                    />
                  );
                })}
              </div>
            </fieldset>
          );
        })}

        {!blockedReason && (
          <label className="block">
            <span className="flex items-baseline justify-between gap-3 mb-2">
              <span className="font-semibold">Add a note</span>
              <span className="order-muted text-sm">Optional</span>
            </span>
            <textarea
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="order-input resize-y"
              placeholder="Anything we should know?"
            />
          </label>
        )}
      </div>
    </OrderSheet>
  );
}
