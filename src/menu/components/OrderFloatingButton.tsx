import { useEffect, useState } from 'react';
import { ArrowRight, Check, Clock } from 'lucide-react';
import { formatPrice } from '../utils/pricing';
import { formatStatus } from '../utils/orderStatus';

type Props = {
  totalItems: number;
  totalPrice: number;
  onClick: () => void;
  statusLabel?: string | null;
  added?: { name: string } | null;
};

export default function OrderFloatingButton({ totalItems, totalPrice, onClick, statusLabel, added }: Props) {
  const [feedback, setFeedback] = useState(added);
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
            <span className="order-badge" key={totalItems}>{feedback ? <Check size={19} /> : totalItems}</span>
            <span className="truncate">{feedback ? 'Added to bag!' : 'View bag'}</span>
            <span className="ml-auto tabular-nums">{formatPrice(totalPrice)}</span>
          </>
        )}
        <ArrowRight size={20} />
      </button>
    </div>
  );
}
