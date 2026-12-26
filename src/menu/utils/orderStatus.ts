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
  'ready for pickup', 'for delivery', 'in delivery', 'out for delivery',
]);

export const isActiveOrderStatus = (value?: string | null) =>
  activeStatuses.has(normalizeStatus(value));

const stoppedStatuses = new Set([
  'cancelled', 'canceled', 'rejected', 'declined', 'failed', 'expired', 'refunded', 'voided',
  'deleted', 'draft',
]);

export const isStoppedOrder = (value?: string | null) =>
  stoppedStatuses.has(normalizeStatus(value));

export type OrderTracking = {
  status: string | null;
  orderNumber: number | null;
  dispatchType: string | null;
  /** Undefined until the status endpoint has answered. */
  progressMessage?: string | null;
  paymentStatus: string | null;
  paymentAmount: number | null;
  paymentLink: string | null;
};

export type OrderScene = 'ticket' | 'confirmed' | 'kitchen' | 'ready' | 'travel' | 'finish';

export function getOrderProgress(value?: string | null, dispatchType?: string | null) {
  const status = normalizeStatus(value);
  const method = normalizeStatus(dispatchType);
  const pickup = method === 'pickup' || method === 'pick up' || status === 'ready for pickup';
  const delivery = !pickup && (method === 'delivery' || method === 'preset delivery');
  const dineIn = method === 'dine in';
  const dispatch = pickup ? 'Pickup' : delivery ? 'Delivery' : dineIn ? 'Dine-in' : '';
  const moving = status === 'in delivery' || status === 'out for delivery';
  // Every order has the same steps from start to finish, so the trail only ever moves forward.
  const steps = ['Placed', 'Confirmed', 'Preparing', 'Ready'];
  if (delivery || moving) steps.push('On the way');
  steps.push(pickup ? 'Picked up' : delivery ? 'Delivered' : dineIn ? 'Served' : 'Complete');

  const stage = (scene: OrderScene, step: number, title: string, note: string) =>
    ({ dispatch, scene, step, steps, title, note });
  switch (status) {
    case 'received':
      return stage('ticket', 0, 'Order received!', 'We’ve got your order. You’ll see it here when the team confirms.');
    case 'accepted':
      return stage('confirmed', 1, 'You’re on the list!', 'The team confirmed your order. Next stop, the kitchen!');
    case 'processing':
    case 'preparing':
      return stage('kitchen', 2, 'In the kitchen', 'We’re making your order. Now for the hard part… waiting for that first bite!');
    case 'ready':
    case 'ready for pickup':
    case 'for delivery':
      if (pickup) return stage('ready', 3, 'Ready for pickup!', 'Come on over and show your order number to the team.');
      return stage('ready', 3, delivery ? 'Ready to go!' : 'All ready!',
        delivery ? 'Your order is packed and waiting to head out.' : 'Your order is ready. Enjoy!');
    case 'in delivery':
    case 'out for delivery':
      return stage('travel', 4, 'On the way!', 'Your order has left the kitchen and is heading your way.');
    case 'delivered':
    case 'done':
    case 'completed':
    case 'picked up':
      return stage('finish', steps.length - 1, pickup ? 'Picked up!' : delivery ? 'Delivered!' : 'All done!',
        'Thanks for ordering with us. Enjoy every bite!');
    default:
      return { dispatch, scene: null, step: -1, steps: [], title: formatStatus(status), note: '' };
  }
}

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
