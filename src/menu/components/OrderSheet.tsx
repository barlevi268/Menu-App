import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ArrowLeft, Minus, Plus, X } from 'lucide-react';

type SheetProps = {
  title: string;
  onClose: () => void;
  onBack?: () => void;
  backLabel?: string;
  busy?: boolean;
  header?: ReactNode;
  hideHeader?: boolean;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
};

export default function OrderSheet({
  title, onClose, onBack, backLabel = 'Back', busy, header, hideHeader,
  footer, children, className = '',
}: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={`order-sheet ${className}`}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) (onBack ?? onClose)();
      }}
      onClick={(event) => {
        if (busy || event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right ||
            event.clientY < box.top || event.clientY > box.bottom) onClose();
      }}
    >
      {!hideHeader && (
        <div className="order-sheet-header">
          <div className="flex items-center gap-3">
            {onBack && (
              <button type="button" className="order-icon" aria-label={backLabel} disabled={busy} onClick={onBack}>
                <ArrowLeft size={21} />
              </button>
            )}
            <h2 className="order-heading flex-1">{title}</h2>
            <button type="button" className="order-icon" aria-label="Close" disabled={busy} onClick={onClose}>
              <X size={21} />
            </button>
          </div>
          {header}
        </div>
      )}
      <div className="order-sheet-body">{children}</div>
      {footer && <div className="order-sheet-footer">{footer}</div>}
    </dialog>
  );
}

type QuantityProps = {
  name: string;
  quantity: number;
  onChange: (quantity: number) => void;
};

export function QuantityControl({ name, quantity, onChange }: QuantityProps) {
  return (
    <div className="order-quantity" role="group" aria-label={`Quantity of ${name}`}>
      <button type="button" disabled={quantity <= 1} aria-label={`Decrease ${name} quantity`}
        onClick={() => onChange(quantity - 1)}><Minus size={17} /></button>
      <span aria-live="polite" className="min-w-5 text-center tabular-nums">{quantity}</span>
      <button type="button" aria-label={`Increase ${name} quantity`}
        onClick={() => onChange(quantity + 1)}><Plus size={17} /></button>
    </div>
  );
}
