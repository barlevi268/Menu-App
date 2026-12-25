import { useState } from 'react';
import { AlertCircle, Check, Copy, ExternalLink, Sparkles, X } from 'lucide-react';
import { formatStatus, getPaymentState, isStoppedOrder, normalizeStatus } from '../utils/orderStatus';
import { formatPrice } from '../utils/pricing';
import OrderSheet from './OrderSheet';
import './OrderSuccessPanel.css';

type OrderSuccessPanelProps = {
  isOpen: boolean;
  orderId?: string | null;
  customerName: string;
  totalPrice: number;
  status: string | null;
  paymentStatus: string | null;
  paymentLink?: string | null;
  statusLink?: string | null;
  onPay: () => void;
  onViewStatus: () => void;
  onBackToMenu: () => void;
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
      <label className="block text-left text-sm">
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
    <button
      type="button"
      className="order-text-action mx-auto mt-2"
      onClick={handleCopy}
      aria-live="polite"
    >
      {result === 'copied' ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
      {result === 'copied' ? 'Link copied' : 'Copy tracking link'}
    </button>
  );
};

const OrderSuccessPanel = ({
  isOpen,
  orderId,
  customerName,
  totalPrice,
  status,
  paymentStatus,
  paymentLink,
  statusLink,
  onPay,
  onViewStatus,
  onBackToMenu,
}: OrderSuccessPanelProps) => {
  if (!isOpen) return null;

  const currentStatus = normalizeStatus(status) || 'received';
  const stopped = isStoppedOrder(currentStatus);
  const payment = getPaymentState(currentStatus, paymentStatus, paymentLink);
  const firstName = customerName.trim().split(/\s+/)[0];
  const title = stopped ? `Order ${currentStatus}` : firstName ? `Thanks, ${firstName}!` : 'Thank you!';
  const message =
    currentStatus === 'received' ? 'We’ve received your order.' :
    currentStatus === 'accepted' ? 'Your order has been accepted.' :
    `Order status · ${formatStatus(currentStatus)}`;

  return (
    <OrderSheet
      title={title}
      hideHeader
      onClose={onBackToMenu}
      footer={
        <div className="space-y-2">
          {payment.canPay && (
            <button type="button" className="order-primary" onClick={onPay}>
              Pay {formatPrice(totalPrice)} <ExternalLink size={17} aria-hidden />
              <span className="sr-only">in a new tab</span>
            </button>
          )}
          <button
            type="button"
            className={payment.canPay ? 'order-secondary' : 'order-primary'}
            onClick={onViewStatus}
          >
            Track order
          </button>
        </div>
      }
    >
      <div className="relative text-center">
        <button
          type="button"
          aria-label="Back to menu"
          className="order-icon absolute right-0 top-0"
          onClick={onBackToMenu}
        >
          <X size={20} aria-hidden />
        </button>
        {stopped ? (
          <AlertCircle className="mx-auto text-[var(--danger)]" size={48} aria-hidden />
        ) : (
          <div className="order-state-icon relative mx-auto motion-safe:animate-[order-pop_.48s_ease-out]" aria-hidden>
            <Sparkles size={22} className="order-spark -left-7 bottom-2" />
            <Check size={40} strokeWidth={2.5} className="order-confirmation-check" />
            <Sparkles size={28} className="order-spark -right-8 top-2" />
          </div>
        )}
        <h2 className="order-heading mt-3 break-words">{title}</h2>
        {!stopped && (
          <p className="order-muted mt-1" role="status">
            {message}
            {payment.needsLink && ' Track your order for payment updates.'}
          </p>
        )}
        <div className="mt-5 border-y border-[var(--line)] py-4">
          <div className="flex items-center justify-between gap-3 font-semibold">
            <span>Order total</span>
            <span>{formatPrice(totalPrice)}</span>
          </div>
          {(paymentStatus || payment.canPay) && (
            <div className="order-muted mt-1 flex justify-between gap-3 text-sm">
              <span>Payment</span>
              <span className="inline-flex items-center gap-1" aria-live="polite">
                {payment.paid && <Check size={16} aria-hidden />}
                {payment.label}
              </span>
            </div>
          )}
          {orderId && <p className="order-muted mt-2 break-all text-left text-sm">Order ID · {orderId}</p>}
        </div>
        {statusLink && <CopyStatusLink key={statusLink} link={statusLink} />}
      </div>
    </OrderSheet>
  );
};

export default OrderSuccessPanel;
