import React from 'react';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';
import type { MenuItem, OrderItem, OrderItemDraft } from '../types';
import { buildDisplayPrice } from '../utils/pricing';
import CustomizeItem from './CustomizeItem';

type ProductDetailOverlayProps = {
  isOpen: boolean;
  product: MenuItem | null;
  imageSrc?: string | null;
  selectedVariant: string | null;
  onVariantChange: (variant: string | null) => void;
  onClose: () => void;
  onOpenImageViewer: () => void;
  orderingUnavailable?: boolean;
  customerOrdersMode: boolean;
  onAddToOrder?: (item: OrderItemDraft) => void;
  editingItem?: OrderItem | null;
  paperView: boolean;
};

const ProductDetailOverlay = ({
  isOpen,
  product,
  imageSrc,
  selectedVariant,
  onVariantChange,
  onClose,
  onOpenImageViewer,
  orderingUnavailable,
  customerOrdersMode,
  onAddToOrder,
  editingItem,
  paperView,
}: ProductDetailOverlayProps) => {
  if (!product || !isOpen) return null;
  const resolvedImage = imageSrc ?? product.image ?? null;

  if (customerOrdersMode) {
    return (
      <CustomizeItem
        key={editingItem?.id ?? product.$id ?? product.id}
        product={product}
        imageSrc={resolvedImage}
        editingItem={editingItem}
        onClose={onClose}
        onAddToOrder={onAddToOrder}
        orderingUnavailable={orderingUnavailable}
      />
    );
  }

  const options = product.options ?? [];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const variants = [...new Set(options.map((option) => option.variant).filter(Boolean))];
  const filteredOptions = selectedVariant
    ? options.filter((option) => option.variant === selectedVariant)
    : options;

  return (
    <div className="menu-overlay">
      <motion.div
        className="menu-backdrop"
        initial={reducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: 0.4 }}
        transition={{ duration: 0.22 }}
        onClick={onClose}
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
        className={`${paperView ? 'bg-[#FFFBF7] dark:bg-gray-800' : 'bg-gray-50 dark:bg-gray-800'} menu-detail-panel min-h-[80vh] max-w-[450px]`}
        initial={reducedMotion ? false : { y: '100%', opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 240, damping: 25, opacity: { duration: 0.22 } }}
      >
        <div className="relative">
          {resolvedImage && (
            <button type="button" className="block w-full" onClick={onOpenImageViewer}>
              <img src={resolvedImage} alt={product.name ?? 'Product image'} className="menu-detail-image" />
            </button>
          )}
          <div className="absolute top-4 right-4">
            <button type="button" onClick={onClose} aria-label="Close" className="menu-detail-close">
              <X className="w-6 h-6 text-gray-700 dark:text-gray-300" />
            </button>
          </div>
        </div>
        <div className="menu-detail-scroll">
          <div className="menu-detail-content">
            <div>
              <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 mr-7">
                {product.name}
              </h1>
              <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
                {product.description}
              </p>
              {variants.length > 0 && (
                <div className="mt-4 space-y-2">
                  <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                    Choose Type
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {variants.map((variant) => (
                      <button
                        key={variant}
                        type="button"
                        onClick={() => onVariantChange(variant ?? null)}
                        aria-pressed={selectedVariant === variant}
                        className={`px-4 py-2 rounded-lg font-medium motion-safe:transition-colors ${
                          selectedVariant === variant
                            ? 'menu-selected'
                            : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
                        }`}
                      >
                        {variant}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {options.length > 0 ? (
                <div className={variants.length ? 'space-y-1 border-t dark:border-gray-700 pt-4' : 'mt-4 space-y-1'}>
                  {filteredOptions.map((option, index) => (
                    <div
                      key={index}
                      className="flex items-center text-gray-700 dark:text-gray-300 border-b dark:border-gray-700 py-3 px-1"
                    >
                      <span className="text-xs mr-2 text-gray-700 dark:text-gray-400">●</span>
                      <span className="font-semibold">{option.name || 'Option'}</span>
                      <span className="mx-2">-</span>
                      <span>{buildDisplayPrice({ options: [option] }, { paperView })}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="font-semibold text-gray-700 dark:text-gray-200 mb-4">
                  {buildDisplayPrice(product, { paperView })}
                </div>
              )}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default ProductDetailOverlay;
