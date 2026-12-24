export const normalizeStatus = (value?: string | null) =>
  (value ?? '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_\s]+/g, ' ')
    .trim()
    .toLowerCase();

export const formatStatus = (value?: string | null) => {
  const status = normalizeStatus(value);
  return status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Not available';
};

const activeStatuses = new Set([
  'received', 'accepted', 'processing', 'preparing', 'ready',
  'ready for pickup', 'in delivery', 'out for delivery',
]);

export const isActiveOrderStatus = (value?: string | null) =>
  activeStatuses.has(normalizeStatus(value));

const stoppedStatuses = new Set([
  'cancelled', 'canceled', 'rejected', 'declined', 'failed', 'expired', 'refunded', 'voided',
]);

export const isStoppedOrder = (value?: string | null) =>
  stoppedStatuses.has(normalizeStatus(value));

export const getPaymentState = (
  orderStatus?: string | null,
  paymentStatus?: string | null,
  paymentLink?: string | null
) => {
  const status = normalizeStatus(paymentStatus);
  const paid = ['paid', 'completed', 'succeeded', 'settled'].includes(status);
  const payable = Boolean(orderStatus) && !isStoppedOrder(orderStatus) &&
    ['', 'pending', 'unpaid', 'awaiting payment', 'failed'].includes(status);
  return {
    paid,
    canPay: payable && Boolean(paymentLink),
    needsLink: payable && !paymentLink,
    label: paid ? 'Paid' : !status && payable && paymentLink ? 'Pending' : formatStatus(status),
  };
};
