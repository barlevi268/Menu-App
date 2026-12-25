import { AlertCircle, CheckCircle2, Clock, ExternalLink, RefreshCw, Truck, Utensils } from 'lucide-react';
import { formatStatus, getPaymentState, isActiveOrderStatus, isStoppedOrder, normalizeStatus } from '../utils/orderStatus';
import { formatPrice } from '../utils/pricing';
import OrderSheet from './OrderSheet';

type OrderStatusPanelProps = {
  isOpen: boolean;
  orderId: string | null;
  status: string | null;
  updatedAt: string | null;
  paymentStatus?: string | null;
  paymentAmount?: number | null;
  isLoading: boolean;
  error: string | null;
  paymentLink?: string | null;
  onPay: () => void;
  onClose: () => void;
  onRefresh: () => void;
};

const statusDetails = (status: string, isLoading: boolean) => {
  switch (status) {
    case '':
      return isLoading
        ? { Icon: Clock, title: 'Checking your order…' }
        : { Icon: AlertCircle, title: 'Status unavailable' };
    case 'received':
      return { Icon: Clock, title: 'Order received' };
    case 'accepted':
      return { Icon: CheckCircle2, title: 'Order accepted' };
    case 'processing':
    case 'preparing':
      return { Icon: Utensils, title: 'In the kitchen' };
    case 'in delivery':
    case 'out for delivery':
      return { Icon: Truck, title: 'On the way' };
    default:
      return {
        Icon: isStoppedOrder(status) ? AlertCircle : CheckCircle2,
        title: formatStatus(status),
      };
  }
};

const OrderStatusPanel = ({
  isOpen,
  orderId,
  status,
  updatedAt,
  paymentStatus,
  paymentAmount,
  isLoading,
  error,
  paymentLink,
  onPay,
  onClose,
  onRefresh,
}: OrderStatusPanelProps) => {
  if (!isOpen) return null;
  const { Icon, title } = statusDetails(normalizeStatus(status), isLoading);
  const payment = getPaymentState(status, paymentStatus, paymentLink);
  const updated = updatedAt ? new Date(updatedAt) : null;
  const amount = typeof paymentAmount === 'number' ? formatPrice(paymentAmount) : null;

  return (
    <OrderSheet
      title="Track order"
      onClose={onClose}
      footer={
        <div className="space-y-2">
          {payment.canPay && (
            <button type="button" className="order-primary" onClick={onPay}>
              Pay {amount ?? 'now'} <ExternalLink size={17} aria-hidden />
              <span className="sr-only">in a new tab</span>
            </button>
          )}
          <button
            type="button"
            className={payment.canPay ? 'order-secondary' : 'order-primary'}
            onClick={onClose}
          >
            Back to menu
          </button>
        </div>
      }
    >
      <div className="flex items-center gap-3 rounded-2xl bg-[var(--tint)] p-4" role="status">
        <Icon key={title} aria-hidden size={30}
          className={status && Icon !== AlertCircle ? 'shrink-0 motion-safe:animate-[order-pop_.36s_ease-out]' : 'shrink-0'}
        />
        <div>
          <h3 className="text-lg font-bold">{title}</h3>
          {isActiveOrderStatus(status) && !error && (
            <p className="order-muted text-sm">Updates automatically</p>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="order-error mt-3">
          We couldn’t get the latest update. Check your connection and refresh.
        </p>
      )}
      {(status || paymentStatus || amount) && (
        <div className="my-4 border-b border-[var(--line)] pb-4">
          <div className="flex items-center justify-between gap-3">
            <span>Payment</span>
            <span className="font-semibold" aria-live="polite">{payment.label}</span>
          </div>
          {amount && (
            <div className="mt-2 flex items-center justify-between gap-3">
              <span>Amount</span>
              <span className="font-semibold">{amount}</span>
            </div>
          )}
          {payment.needsLink && (
            <p className="order-muted mt-2 text-sm">No payment link yet. Check back here for updates.</p>
          )}
        </div>
      )}
      {orderId && <p className="order-muted mt-4 break-all text-sm">Order ID · {orderId}</p>}
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 text-sm">
        {updated && Number.isFinite(updated.getTime()) && (
          <span className="order-muted">
            Updated {updated.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
          </span>
        )}
        <button
          type="button"
          className="order-text-action disabled:opacity-60"
          onClick={onRefresh}
          disabled={isLoading}
          aria-label="Refresh status"
        >
          <RefreshCw size={16} aria-hidden className={isLoading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>
    </OrderSheet>
  );
};

export default OrderStatusPanel;
