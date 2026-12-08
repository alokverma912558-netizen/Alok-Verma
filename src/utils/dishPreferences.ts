import type { MenuItem, SpiceLevel } from '../types';

export const SPICE_OPTIONS: SpiceLevel[] = ['Mild', 'Medium', 'Spicy', 'Extra Spicy'];
export const BREAD_TEXTURE_OPTIONS: SpiceLevel[] = ['Soft', 'Normal', 'Crispy'];

export type DishPreferenceKind = 'spice' | 'bread' | 'none';

export interface DishPreferenceConfig {
  kind: DishPreferenceKind;
  label: string;
  options: SpiceLevel[];
  defaultValue: SpiceLevel;
}

const BREAD_PATTERN =
  /\b(roti|naan|paratha|parantha|kulcha|chapati|phulka|fulka|bhatura|poori|puri|lachha|missi|rumali|tandoori roti|bread|breads|garlic bread|pav|bun)\b/i;

const NON_SPICY_PATTERN =
  /\b(beverage|beverages|drink|drinks|dessert|desserts|sweet|sweets|lassi|chaas|buttermilk|coffee|tea|chai|shake|milkshake|smoothie|mojito|cooler|juice|lemonade|soda|coke|pepsi|sprite|water|mineral|ice\s*cream|kulfi|gulab\s*jamun|rasmalai|rasgulla|jalebi|halwa|kheer|brownie|cake|pastry|custard|falooda|raita|curd|dahi|salad|papad|plain\s*rice|steamed\s*rice|jeera\s*rice)\b/i;

/**
 * Returns the appropriate customization options for a menu item:
 * - Breads (Roti, Naan, Paratha, Kulcha, etc.) -> Texture: Soft / Normal / Crispy
 * - Beverages, Desserts, Raita, Plain Rice -> None (no spice selector)
 * - Savory dishes (Dal, Curries, Starters, Biryani, Chinese, etc.) -> Spice: Mild / Medium / Spicy / Extra Spicy
 */
export function getDishPreferenceConfig(
  item: Pick<MenuItem, 'name' | 'category' | 'defaultSpice'>
): DishPreferenceConfig {
  const haystack = `${item.category || ''} ${item.name || ''}`;

  if (BREAD_PATTERN.test(haystack)) {
    const validDefault = BREAD_TEXTURE_OPTIONS.includes(item.defaultSpice)
      ? item.defaultSpice
      : 'Normal';
    return {
      kind: 'bread',
      label: 'Style',
      options: BREAD_TEXTURE_OPTIONS,
      defaultValue: validDefault,
    };
  }

  if (NON_SPICY_PATTERN.test(haystack)) {
    return {
      kind: 'none',
      label: '',
      options: [],
      defaultValue: 'Regular',
    };
  }

  const validSpice = SPICE_OPTIONS.includes(item.defaultSpice) ? item.defaultSpice : 'Medium';
  return {
    kind: 'spice',
    label: 'Spice',
    options: SPICE_OPTIONS,
    defaultValue: validSpice,
  };
}

/**
 * Compact badge label for menu cards (returns null for non-spicy Regular items so drinks/sweets stay clean).
 */
export function getDishPreferenceBadge(
  item: Pick<MenuItem, 'name' | 'category' | 'defaultSpice'>
): string | null {
  const cfg = getDishPreferenceConfig(item);
  if (cfg.kind === 'none') return null;
  return cfg.defaultValue;
}

/**
 * Whether an order line's saved preference should be displayed on KOTs/receipts/trackers.
 */
export function shouldShowPreferenceTag(value?: SpiceLevel | string): boolean {
  return Boolean(value && value !== 'Regular');
}
