import { useState } from 'react';
import { Check, Copy, ExternalLink, Phone, RefreshCw } from 'lucide-react';
import { getOrderProgress, getPaymentState, isStoppedOrder, type OrderTracking } from '../utils/orderStatus';
import { formatPrice } from '../utils/pricing';
import OrderSheet from './OrderSheet';
import OrderTracker from './OrderTracker';

type OrderStatusPanelProps = {
  order: OrderTracking | null;
  /** Set right after checkout, to thank the customer. */
  placedBy?: string | null;
  isLoading: boolean;
  failed: boolean;
  paymentLink: string | null;
  statusLink: string | null;
  phone: string;
  brand: string;
  dark: boolean;
  onPay: () => void;
  onClose: () => void;
  onRefresh: () => void;
};

const CopyStatusLink = ({ link }: { link: string }) => {
  const [result, setResult] = useState<'ready' | 'copied' | 'manual'>('ready');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setResult('copied');
    } catch {
      setResult('manual');
    }
  };

  if (result === 'manual') {
    return (
      <label className="mt-3 block text-left text-sm">
        Select and copy your tracking link
        <input
          className="order-input mt-2"
          readOnly
          autoFocus
          onFocus={(event) => event.target.select()}
          value={link}
        />
      </label>
    );
  }

  return (
    <button type="button" className="order-text-action mx-auto mt-2" onClick={handleCopy} aria-live="polite">
      {result === 'copied' ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
      {result === 'copied' ? 'Link copied' : 'Copy tracking link'}
    </button>
  );
};

export default function OrderStatusPanel({
  order, placedBy, isLoading, failed, paymentLink, statusLink, phone, brand, dark, onPay, onClose, onRefresh,
}: OrderStatusPanelProps) {
  const status = order?.status ?? null;
  const payment = getPaymentState(status, order?.paymentStatus, paymentLink);
  const { dispatch, scene } = getOrderProgress(status, order?.dispatchType);
  const total = typeof order?.paymentAmount === 'number' ? formatPrice(order.paymentAmount) : null;
  const justPlaced = placedBy != null;
  const firstName = placedBy?.trim().split(/\s+/)[0];
  const dialNumber = phone.replace(/[^+\d]/g, '');

  return (
    <OrderSheet
      title={justPlaced ? (firstName ? `Thanks, ${firstName}!` : 'Thank you!') : 'Your order'}
      onClose={onClose}
      footer={
        <div className="space-y-2">
          {payment.canPay && (
            <button type="button" className="order-primary" onClick={onPay}>
              Pay {total ?? 'now'} <ExternalLink size={17} aria-hidden />
              <span className="sr-only">in a new tab</span>
            </button>
          )}
          <button type="button" className={payment.canPay ? 'order-secondary' : 'order-primary'} onClick={onClose}>
            Back to menu
          </button>
        </div>
      }
    >
      <OrderTracker
        status={status}
        dispatchType={order?.dispatchType ?? null}
        message={order?.progressMessage}
        failed={failed}
        justPlaced={justPlaced}
        brand={brand}
        dark={dark}
      />

      {isStoppedOrder(status) && dialNumber && (
        <a className="order-text-action mt-2" href={`tel:${dialNumber}`}>
          <Phone size={16} aria-hidden /> Call {phone}
        </a>
      )}
      {failed && (
        <div role="alert" className="mt-3 text-center">
          <p className="order-error">We couldn’t get the latest update. Check your connection.</p>
          <button type="button" className="order-text-action mx-auto disabled:opacity-60" onClick={onRefresh} disabled={isLoading}>
            <RefreshCw size={16} aria-hidden className={isLoading ? 'motion-safe:animate-spin' : ''} /> Try again
          </button>
        </div>
      )}

      {order && (
        <dl className="order-line mb-0 mt-5 space-y-2 text-[15px]">
          {order.orderNumber != null && (
            <div className="flex justify-between gap-3">
              <dt className="order-muted">Order number</dt>
              <dd className="font-bold tabular-nums">#{order.orderNumber}</dd>
            </div>
          )}
          {dispatch && (
            <div className="flex justify-between gap-3">
              <dt className="order-muted">Getting it by</dt>
              <dd className="font-semibold">{dispatch}</dd>
            </div>
          )}
          {total && (
            <div className="flex justify-between gap-3">
              <dt className="order-muted">Total</dt>
              <dd className="font-semibold tabular-nums">{total}</dd>
            </div>
          )}
          {(order.paymentStatus || payment.canPay) && (
            <div className="flex justify-between gap-3">
              <dt className="order-muted">Payment</dt>
              <dd className="inline-flex items-center gap-1 font-semibold" aria-live="polite">
                {payment.paid && <Check size={16} aria-hidden />}{payment.label}
              </dd>
            </div>
          )}
        </dl>
      )}
      {order && payment.needsLink && scene !== 'finish' && (
        <p className="order-muted mt-3 text-center text-sm">No payment link yet. It will show up here.</p>
      )}
      {statusLink && !isStoppedOrder(status) && <CopyStatusLink key={statusLink} link={statusLink} />}
    </OrderSheet>
  );
}
