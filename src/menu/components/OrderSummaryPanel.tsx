import { useState } from 'react';
import { ArrowRight, Check, Pencil, Plus, ShoppingBag, Trash2, Undo2 } from 'lucide-react';
import type { OrderItem } from '../types';
import { formatPrice } from '../utils/pricing';
import OrderSheet, { QuantityControl } from './OrderSheet';

export function CheckoutSteps({ step }: { step: 1 | 2 | 3 }) {
  return (
    <ol aria-label="Checkout progress" className="order-progress">
      {['Bag', 'Details', 'Review'].map((label, index) => (
        <li key={label} aria-current={index + 1 === step ? 'step' : undefined}>
          <span>{index + 1 < step ? <Check size={15} strokeWidth={3} /> : index + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}

export function ItemChoices({ item }: { item: OrderItem }) {
  const choices = [item.variant, item.optionName, ...(item.selectedAddOns ?? []).map(a => a.itemName)]
    .filter(Boolean).join(' · ');
  return (
    <div className="order-muted text-sm">
      {choices && <p>{choices}</p>}
      {item.note && <p className="mt-1 italic whitespace-pre-line">“{item.note}”</p>}
    </div>
  );
}

type OrderSummaryPanelProps = {
  returning: boolean;
  items: OrderItem[];
  totalPrice: number;
  canCheckout: boolean;
  issues: Map<string, 'unavailable' | 'changed'>;
  onClose: () => void;
  onCheckout: () => void;
  onEdit: (item: OrderItem) => void;
  onUpdateQuantity: (id: string, quantity: number) => void;
  onRemove: (id: string) => void;
  onRestore: (item: OrderItem, index: number) => void;
};

export default function OrderSummaryPanel({
  returning, items, totalPrice, canCheckout, issues, onClose, onCheckout, onEdit, onUpdateQuantity, onRemove, onRestore,
}: OrderSummaryPanelProps) {
  const [removed, setRemoved] = useState<{ item: OrderItem; index: number } | null>(null);
  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  const addMore = (
    <button type="button" onClick={onClose} className="order-text-action mx-auto">
      <Plus size={18} /> Add more items
    </button>
  );

  return (
    <OrderSheet title="Your bag" onClose={onClose} header={<CheckoutSteps step={1} />}
      direction={returning ? 'back' : undefined}
      footer={
        <>
          {removed && (
            <div role="status" className="order-undo" key={removed.item.id}>
              <span className="truncate">{removed.item.name} removed</span>
              <button type="button" className="order-text-action" onClick={() => {
                onRestore(removed.item, removed.index);
                setRemoved(null);
              }}>
                <Undo2 size={16} /> Undo
              </button>
            </div>
          )}
          {count ? (
            <>
              <div className="flex items-center justify-between mb-3">
                <span>Total <span className="order-muted text-sm">({count} {count === 1 ? 'item' : 'items'})</span></span>
                <strong aria-live="polite" className="text-xl tabular-nums">
                  <span className="order-value" key={totalPrice}>{formatPrice(totalPrice)}</span>
                </strong>
              </div>
              {!canCheckout && <p className="order-muted mb-3 text-sm">Online ordering is currently unavailable.</p>}
              <button type="button" onClick={onCheckout} className="order-primary" disabled={!canCheckout || issues.size > 0}>
                Checkout <ArrowRight size={19} />
              </button>
            </>
          ) : <button type="button" className="order-primary" onClick={onClose}>Browse menu</button>}
        </>
      }
    >
      {count ? (
        <>
          {items.map((item, index) => (
            <article className="order-line" key={item.id}>
              <div className="flex gap-3 items-start">
                {item.image && <img className="w-16 h-16 rounded-2xl object-cover" src={item.image} alt=""
                  onError={e => { e.currentTarget.hidden = true; }} />}
                <div className="min-w-0 flex-1">
                  <h3 className="text-[17px] font-bold">{item.name}</h3>
                  <ItemChoices item={item} />
                </div>
                <strong className="tabular-nums">{formatPrice(item.unitPrice * item.quantity)}</strong>
              </div>
              {issues.has(item.id) && (
                <p className="order-error mt-2">
                  {issues.get(item.id) === 'unavailable'
                    ? 'This item is unavailable. Remove it to check out.'
                    : 'The price or options changed. Edit this item to confirm your choices.'}
                </p>
              )}
              <div className="flex items-center justify-between mt-3 gap-2">
                <QuantityControl quantity={item.quantity} name={item.name}
                  onChange={value => onUpdateQuantity(item.id, value)} />
                <div className="flex gap-2 items-center">
                  {issues.get(item.id) !== 'unavailable' ? (
                    <button type="button" className="order-text-action" aria-label={`Edit ${item.name}`}
                      onClick={() => onEdit(item)}>
                      <Pencil size={15} /> Edit
                    </button>
                  ) : null}
                  <button type="button" className="order-icon" aria-label={`Remove ${item.name}`}
                    onClick={() => { setRemoved({ item, index }); onRemove(item.id); }}>
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>
            </article>
          ))}
          {addMore}
        </>
      ) : (
        <div className="text-center py-3">
          <div className="order-state-icon mx-auto mb-4"><ShoppingBag size={34} aria-hidden /></div>
          <p className="font-semibold">Your bag is empty</p>
        </div>
      )}
    </OrderSheet>
  );
}
