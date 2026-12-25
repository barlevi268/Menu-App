import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Clock, ShoppingBag } from 'lucide-react';
import { formatPrice } from '../utils/pricing';
import { formatStatus } from '../utils/orderStatus';

export type AddedItem = { name: string; origin?: DOMRect };

type Props = {
  totalItems: number;
  totalPrice: number;
  onClick: () => void;
  statusLabel?: string | null;
  added?: AddedItem | null;
};

export default function OrderFloatingButton({ totalItems, totalPrice, onClick, statusLabel, added }: Props) {
  const [feedback, setFeedback] = useState(added);
  const badge = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const origin = added?.origin;
    const target = badge.current;
    if (!origin || !target || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Anchor the flight to the badge so it lands in the right place at any width.
    const end = target.getBoundingClientRect();
    target.style.setProperty('--from-x', `${origin.left + (origin.width - end.width) / 2 - end.left}px`);
    target.style.setProperty('--from-y', `${origin.top + (origin.height - end.height) / 2 - end.top}px`);
  }, [added]);
  useEffect(() => {
    setFeedback(added);
    if (!added) return;
    const timer = window.setTimeout(() => setFeedback(null), 1700);
    return () => window.clearTimeout(timer);
  }, [added]);
  if (!statusLabel && !totalItems) return null;

  return (
    <div className="order-float">
      <div role="status" className="sr-only">
        {feedback && `${feedback.name} added to bag, ${totalItems} ${totalItems === 1 ? 'item' : 'items'}, ${formatPrice(totalPrice)}`}
      </div>
      <button type="button" onClick={onClick} className="order-primary"
        aria-label={statusLabel ? `Track order, ${formatStatus(statusLabel)}` :
          `View bag, ${totalItems} ${totalItems === 1 ? 'item' : 'items'}, ${formatPrice(totalPrice)}`}>
        {statusLabel ? (
          <><Clock size={20} /> Track order <span className="ml-auto text-sm">{formatStatus(statusLabel)}</span></>
        ) : (
          <>
            <span className="order-badge" ref={badge} key={totalItems}>
              {added?.origin && <span className="order-flight" aria-hidden><ShoppingBag size={19} /></span>}
              <span className="order-badge-content">{feedback ? <Check size={19} /> : totalItems}</span>
            </span>
            <span className="truncate order-bag-label" key={feedback ? 'added' : 'view'}>
              {feedback ? 'Added to bag!' : 'View bag'}
            </span>
            <span className="ml-auto tabular-nums order-value" key={`price-${totalPrice}`}>{formatPrice(totalPrice)}</span>
          </>
        )}
        <ArrowRight size={20} />
      </button>
    </div>
  );
}
