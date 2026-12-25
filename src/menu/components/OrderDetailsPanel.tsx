import { useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Bike, Check, Loader2, MapPin, Pencil, ShoppingBag, User, Utensils } from 'lucide-react';
import type { CustomerDetails, OrderItem } from '../types';
import { formatPrice } from '../utils/pricing';
import OrderSheet from './OrderSheet';
import { CheckoutSteps, ItemChoices } from './OrderSummaryPanel';

export type DispatchOption = {
  key: string;
  label: string;
  instructions?: string | null;
  requiresAddress?: boolean;
  presetLocations?: Array<{ name: string; address: string }>;
};

type OrderDetailsPanelProps = {
  customer: CustomerDetails;
  items: OrderItem[];
  totalPrice: number;
  dispatchOptions: DispatchOption[];
  pickupAddress?: string | null;
  onUpdateCustomer: (patch: Partial<CustomerDetails>) => void;
  onBack: () => void;
  onClose: () => void;
  onSendOrder: () => void;
  isSubmitting: boolean;
  submitError: string | null;
};

export default function OrderDetailsPanel({
  customer, items, totalPrice, dispatchOptions, pickupAddress, onUpdateCustomer,
  onBack, onClose, onSendOrder, isSubmitting, submitError,
}: OrderDetailsPanelProps) {
  const [step, setStep] = useState<'details' | 'review' | 'edit'>('details');
  const review = step === 'review';
  const [attempted, setAttempted] = useState(false);
  const selected = dispatchOptions.find(option => option.key === customer.dispatchType);
  const locations = selected?.presetLocations ?? [];
  const { address, notes } = customer.dispatchInfo;
  const preset = locations.find(place => place.address === address);
  const pickup = selected?.key.toLowerCase() === 'pickup';
  const destination = selected?.requiresAddress ? address : pickup ? pickupAddress : '';
  const savedAddresses = useRef(new Map<string, CustomerDetails['dispatchInfo']>());

  const changeMethod = (option: DispatchOption) => {
    if (option === selected) return;
    savedAddresses.current.set(customer.dispatchType, customer.dispatchInfo);
    const saved = savedAddresses.current.get(option.key);
    onUpdateCustomer({
      dispatchType: option.key,
      dispatchInfo: saved ?? { address: option.presetLocations?.[0]?.address ?? '', notes: '' },
    });
  };

  const digits = customer.phone.replace(/\D/g, '');
  const errors = {
    name: !customer.name.trim() && 'Enter your name so we know who the order is for.',
    phone: (!/^[+\d() .-]+$/.test(customer.phone.trim()) || digits.length < 7 || digits.length > 15)
      && 'Enter a phone number with 7 to 15 digits.',
    address: selected?.requiresAddress && (!address.trim() || (locations.length > 0 && !preset))
      && (locations.length ? 'Select a delivery location.' : 'Enter your delivery address.'),
  };
  const errorProps = (field: keyof typeof errors) => attempted && errors[field]
    ? { 'aria-invalid': true, 'aria-describedby': `error-${field}` } : {};
  const feedback = (field: keyof typeof errors) => attempted && errors[field]
    ? <p className="order-error mt-1" id={`error-${field}`} role="alert">{errors[field]}</p> : null;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    const invalid = Object.entries(errors).find(([, value]) => value);
    if (invalid || !selected) {
      setAttempted(true);
      if (review) setStep('edit');
      else if (invalid) event.currentTarget.querySelector<HTMLElement>(`[name="${invalid[0]}"]`)?.focus();
      return;
    }
    if (review) onSendOrder();
    else setStep('review');
  };
  const edit = () => setStep('edit');

  return (
    <OrderSheet key={step} title={review ? 'Review order' : 'Your details'}
      direction={step === 'edit' ? 'back' : 'forward'}
      header={<CheckoutSteps step={review ? 3 : 2} />} onClose={onClose}
      onBack={review ? edit : onBack} backLabel={review ? 'Back to details' : 'Back to bag'}
      busy={isSubmitting}
      footer={
        <>
          {review && submitError && <p className="order-error mb-3" role="alert">{submitError}</p>}
          <button type="submit" form="checkout" disabled={isSubmitting || !selected} className="order-primary">
            {isSubmitting ? <><Loader2 size={19} className="animate-spin" /> Placing order…</> :
              <>{review ? 'Place order' : 'Review order'} · {formatPrice(totalPrice)} <ArrowRight size={18} /></>}
          </button>
        </>
      }
    >
      <form id="checkout" noValidate onSubmit={submit}>
        {!review ? (
          <div className="order-details">
            <fieldset>
              <legend>How would you like your order?</legend>
              <div className="order-methods">
                {dispatchOptions.map(option => {
                  const Icon = option.requiresAddress ? Bike :
                    option.key.toLowerCase().includes('dine') ? Utensils : ShoppingBag;
                  return (
                    <label key={option.key}>
                      <input type="radio" name="method" className="sr-only" checked={option === selected}
                        onChange={() => changeMethod(option)} />
                      <Icon size={19} aria-hidden="true" />
                      {option.label}
                      {option === selected && <Check size={16} strokeWidth={3} aria-hidden="true" />}
                    </label>
                  );
                })}
              </div>
              {selected?.instructions && <p className="order-muted text-sm mt-2 whitespace-pre-line">{selected.instructions}</p>}
              {pickup && pickupAddress && <p className="order-muted text-sm mt-2">{pickupAddress}</p>}
            </fieldset>
            {selected?.requiresAddress && (
              <>
                <div className="order-address">
                  {locations.length > 0 ? (
                    <>
                      <label htmlFor="address">Delivery location</label>
                      <select id="address" name="address" className="order-input" required value={address}
                        {...errorProps('address')} onChange={e => onUpdateCustomer({ dispatchInfo: { address: e.target.value, notes } })}>
                        {locations.map(place => <option key={place.address} value={place.address}>{place.name}</option>)}
                      </select>
                      <p className="text-sm order-muted mt-2">{preset?.address}</p>
                    </>
                  ) : (
                    <>
                      <label htmlFor="address">Delivery address</label>
                      <input id="address" name="address" className="order-input" required autoComplete="street-address"
                        placeholder="Building, street, city" value={address} {...errorProps('address')}
                        onChange={e => onUpdateCustomer({ dispatchInfo: { address: e.target.value, notes } })} />
                    </>
                  )}
                  {feedback('address')}
                </div>
                <div className="order-address">
                  <label htmlFor="delivery-notes">Rider instructions <span>(optional)</span></label>
                  <textarea id="delivery-notes" className="order-input" rows={2} value={notes}
                    placeholder="Unit number, gate or meeting point"
                    onChange={e => onUpdateCustomer({ dispatchInfo: { address, notes: e.target.value } })} />
                </div>
              </>
            )}
            <div>
              <label htmlFor="customer-name">Your name</label>
              <input name="name" id="customer-name" required autoComplete="name" className="order-input"
                value={customer.name} onChange={e => onUpdateCustomer({ name: e.target.value })}
                placeholder="Name for the order" {...errorProps('name')} />
              {feedback('name')}
            </div>
            <div>
              <label htmlFor="customer-phone">Phone number</label>
              <input name="phone" id="customer-phone" type="tel" required autoComplete="tel" className="order-input"
                value={customer.phone} onChange={e => onUpdateCustomer({ phone: e.target.value })}
                placeholder="09XX XXX XXXX" {...errorProps('phone')} />
              {feedback('phone')}
              <p className="order-muted text-sm mt-2">In case we need to reach you about your order.</p>
            </div>
          </div>
        ) : (
          <div className="order-details">
            <section className="order-recap">
              <div className="flex justify-between gap-2 items-center">
                <h3>Your items</h3>
                <button type="button" className="order-text-action" disabled={isSubmitting} onClick={onBack}>
                  <Pencil size={14} /> Edit bag
                </button>
              </div>
              {items.map(item => (
                <div className="flex gap-2 py-2" key={item.id}>
                  <b>{item.quantity}×</b>
                  <div className="flex-1 min-w-0"><strong>{item.name}</strong><ItemChoices item={item} /></div>
                  <span>{formatPrice(item.unitPrice * item.quantity)}</span>
                </div>
              ))}
              <div className="flex justify-between pt-3 mt-2 border-t border-dashed border-[var(--line)] font-bold">
                <span>Total</span><span>{formatPrice(totalPrice)}</span>
              </div>
            </section>
            <section className="order-recap">
              <div className="flex items-center gap-2">
                <MapPin size={18} />
                <h3 className="flex-1">{selected?.label}</h3>
                <button type="button" className="order-text-action" disabled={isSubmitting} onClick={edit}>
                  <Pencil size={14} /> Edit details
                </button>
              </div>
              {destination && <p className="ml-6 mb-2 text-sm">{preset && selected?.requiresAddress && <strong>{preset.name} · </strong>}{destination}</p>}
              {selected?.requiresAddress && notes && <p className="ml-6 order-muted text-sm whitespace-pre-line">{notes}</p>}
              <div className="flex items-center gap-2 mt-2">
                <User size={18} className="shrink-0" />
                <span>{customer.name.trim()} · {customer.phone.trim()}</span>
              </div>
            </section>
            <div>
              <label htmlFor="order-notes">Note for the team <span>(optional)</span></label>
              <textarea id="order-notes" rows={2} placeholder="Any special requests?" className="order-input"
                disabled={isSubmitting} value={customer.notes}
                onChange={e => onUpdateCustomer({ notes: e.target.value })} />
            </div>
            <p className="text-sm text-center order-muted">You’ll see payment details after placing your order.</p>
          </div>
        )}
      </form>
    </OrderSheet>
  );
}
