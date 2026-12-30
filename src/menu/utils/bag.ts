import type { MenuItem, OrderItem } from '../types';
import { getRowBasePrice, parsePriceValue } from './pricing';

export const productKey = (product: MenuItem) =>
  String(product.$id ?? product.id ?? product.name ?? 'item');

// A saved bag can outlive the prices, stock and customization rules it was built with.
export function getBagIssues(items: OrderItem[], products: MenuItem[]) {
  const catalog = new Map(products.map(product => [productKey(product), product]));
  const issues = new Map<string, 'unavailable' | 'changed'>();
  for (const item of items) {
    const product = catalog.get(item.productId);
    // The server refuses online orders for items that staff price at each sale.
    if (!product || product.outofstock || product.dynamicPrice) {
      issues.set(item.id, 'unavailable');
      continue;
    }
    const option = product.options?.find(opt =>
      (opt.name ?? '') === (item.optionName ?? '') && (opt.variant ?? '') === (item.variant ?? '')
    );
    if (!option && (product.options?.length || item.optionName || item.variant)) {
      issues.set(item.id, 'changed');
      continue;
    }
    let price = option?.price == null ? getRowBasePrice(product) : parsePriceValue(option.price);
    const extras = item.selectedAddOns ?? [];
    const groups = product.addOnGroups ?? [];
    for (const group of groups) {
      const count = extras.filter(a => a.groupId === group.id).length;
      const min = Math.max(group.minSelect ?? 0, group.required ? 1 : 0);
      if (min > (group.addOnItems?.length ?? 0) || (group.maxSelect && group.maxSelect > 0 && min > group.maxSelect)) {
        issues.set(item.id, 'unavailable');
        break;
      }
      if (count < min || (group.maxSelect && group.maxSelect > 0 && count > group.maxSelect)) {
        issues.set(item.id, 'changed');
      }
    }
    if (issues.has(item.id)) continue;
    for (const extra of extras) {
      const group = groups.find(g => g.id === extra.groupId);
      const choice = group?.addOnItems?.find(a => a.id === extra.itemId);
      if (!choice || choice.outofstock) issues.set(item.id, 'changed');
      price += parsePriceValue(choice?.price);
    }
    if (price.toFixed(2) !== item.unitPrice.toFixed(2)) issues.set(item.id, 'changed');
  }
  return issues;
}
