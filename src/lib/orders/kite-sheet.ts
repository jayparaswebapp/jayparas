import type { SkuOption } from '@/app/(app)/billing/invoices/invoice-form';
import { parseKiteName } from './order-pad';

/**
 * The paper "Kitethread Order Form" (A4) as data. Each box is linked to
 * products by brand + cord + size taken from the product name, e.g.
 * "24 Carat 9/900 Mtr. 540B" → brand 24 Carat, 9 cord, 900 Mtr.
 * A product can show in more than one box (it's the same qty everywhere).
 * Rows with no product at all are hidden (they come back once the product
 * is added). Every other kite product is listed after the sheet by company
 * — Kite, Ready, Firki first — exactly as named in the product list.
 */

/** Sections after the sheet, in this order; other companies follow A–Z. */
const AFTER_SHEET = ['KITE', 'READY', 'FIRKI'];

const BLACK = /\bbl\w*k\b/i;

export interface SheetRowDef {
  label: string;
  /** Brands as parseKiteName returns them (case-insensitive). */
  brands?: string[];
  /** Product name must / must not match. */
  include?: RegExp;
  exclude?: RegExp;
  /** Use this cord instead of the column's (e.g. "Bear 8 Cord"). */
  cord?: number;
  /** Single-qty rows: the size|cord key, e.g. "900 Mtr|3". */
  at?: string;
  /** Rows for products not named "<brand> <cord>/<size>": match the full name. */
  name?: RegExp;
}

export interface SheetColDef {
  label: string;
  /** "900 Mtr|9"; "*" = the row's own `at` / `name`. */
  key: string;
  /** Other sizes counted in this box, e.g. 6 cord 2000 Mtr in 6/250 Gms. */
  alt?: string[];
}

export interface SheetBlockDef {
  title: string;
  /** Optional header over groups of columns, e.g. 900 Mtr. over 6/9/12. */
  groups?: { label: string; span: number }[];
  cols: SheetColDef[];
  rows: SheetRowDef[];
  /** Wide = the main grid (takes the full left side). */
  wide?: boolean;
}

// 6 cord: 2000 Mtr is counted as 250 Gms and 4000 Mtr as 500 Gms.
const SIX_CORD_ALT: Record<string, string[]> = {
  '250 Gms': ['2000 Mtr|6'],
  '500 Gms': ['4000 Mtr|6'],
};

const cords = (size: string, label: string) => ({
  label,
  span: 3,
  cols: [6, 9, 12].map((c) => ({
    label: String(c),
    key: `${size}|${c}`,
    alt: c === 6 ? SIX_CORD_ALT[size] : undefined,
  })),
});
const G900 = cords('900 Mtr', '900 Mtr.');
const G250 = cords('250 Gms', '250 Gms.');
const G500 = cords('500 Gms', '500 Gms.');

const QTY: SheetColDef[] = [{ label: 'Qty', key: '*' }];
const NINE: SheetColDef[] = [
  { label: '9/250', key: '250 Gms|9' },
  { label: '9/500', key: '500 Gms|9' },
];

export const KITE_SHEET: SheetBlockDef[] = [
  {
    title: 'Products',
    wide: true,
    groups: [G900, G250, G500].map((g) => ({ label: g.label, span: g.span })),
    cols: [...G900.cols, ...G250.cols, ...G500.cols],
    rows: [
      { label: 'Griffin', brands: ['Griffin'], exclude: BLACK },
      { label: 'Bear No. 2', brands: ['Bear'], exclude: /no\.?\s*-?\s*[15]\b|v\s*cone/i },
      { label: 'Bear No. 5', brands: ['Bear'], include: /no\.?\s*-?\s*5\b/i },
      { label: 'Sankal', brands: ['Sankal', 'Super Sankal', 'Maha Sankal'] },
      { label: '24 Carat', brands: ['24 Carat'] },
      { label: 'Challenge', brands: ['Challenge'] },
      { label: 'Agni', brands: ['Agni'] },
      { label: 'AK-56 Marvel', brands: ['AK-56 Marvel'] },
      { label: 'Supreme Panda', brands: ['Supreme Panda'] },
    ],
  },
  {
    title: 'Name',
    cols: NINE,
    rows: [
      { label: 'Gun', brands: ['Gun'] },
      { label: 'Mashaal', brands: ['Mashaal'] },
      { label: 'Trust', brands: ['Trust'] },
      { label: 'Krishna', brands: ['Krishna'] },
      { label: 'Kala Chand', brands: ['Kalachand', 'Kala Chand'] },
      { label: 'Tez', brands: ['Tez'] },
      { label: 'Ninja', brands: ['Ninja'] },
      { label: 'Griffin Black', brands: ['Griffin'], include: BLACK },
      { label: 'Challenge Black', brands: ['Challenge'], include: BLACK },
      { label: 'Bear 8 Cord', brands: ['Bear'], cord: 8 },
      { label: 'HP', brands: ['HP'], exclude: BLACK },
      { label: 'HP (B)', brands: ['HP'], include: BLACK },
      { label: 'Falcon', brands: ['Falcon'] },
      { label: 'Bear No. 1', brands: ['Bear'], include: /no\.?\s*-?\s*1\b/i },
      { label: 'AK-56', brands: ['AK-56'] },
      { label: 'King Panda', brands: ['King Panda'] },
      { label: 'Diamond AK-56', brands: ['AK-56 Diamond'] },
      { label: 'Rangila Panda', brands: ['Rangeela Panda', 'Rangila Panda'] },
      { label: 'Chain', brands: ['Chain'] },
      { label: 'Yuva', brands: ['Yuva'] },
      { label: 'Organica', brands: ['Organica Panda', 'Organica'] },
      { label: 'Tejas', brands: ['Tejas'] },
      { label: 'Titanium Panda', brands: ['Titanium Panda'] },
      { label: 'Palladium', brands: ['Palladium'] },
      { label: 'Panda Gold', brands: ['Panda Gold'] },
      { label: 'Platinum Panda', brands: ['Platinum Panda'] },
      { label: 'Vardhman', brands: ['Vardhman'] },
    ],
  },
  {
    title: '9/900 Mtrs.',
    cols: QTY,
    rows: [
      { label: 'AK Premium', brands: ['AK Premium'], at: '900 Mtr|9' },
      { label: 'Gun 800', brands: ['Gun'], at: '800 Mtr|9' },
      { label: 'Panda 330', brands: ['Panda'], at: '900 Mtr|9' },
      { label: 'Panda 3235', brands: ['Panda (5)'], at: '1000 Mtr|9' },
      { label: 'Panda 3232', brands: ['Panda (2)'], at: '1000 Mtr|9' },
      { label: 'Baazigar', brands: ['Baazigar'], at: '900 Mtr|9' },
      { label: 'HP 1202', brands: ['HP'], at: '900 Mtr|9' },
      { label: 'AK-56 No. 2', brands: ['AK-56'], at: '900 Mtr|9' },
      { label: 'Bear V Cone 900', brands: ['Bear'], include: /v\s*cone/i, at: '900 Mtr|9' },
      { label: 'Bear V Cone 1000', brands: ['Bear'], include: /v\s*cone/i, at: '1000 Mtr|9' },
      {
        label: 'Bear No. 5 1000',
        brands: ['Bear'],
        include: /no\.?\s*-?\s*5\b/i,
        exclude: /v\s*cone/i,
        at: '1000 Mtr|9',
      },
    ],
  },
  {
    title: '3/900 Mtr',
    cols: QTY,
    rows: ['Rocket', 'Krishna', 'Gun', 'Agni', 'Kalachand'].map((b) => ({
      label: b,
      brands: [b],
      at: '900 Mtr|3',
    })),
  },
  {
    title: 'Name',
    groups: [
      { label: '9 Cord', span: 2 },
      { label: '12 Cord', span: 2 },
    ],
    cols: [
      { label: '250', key: '250 Gms|9' },
      { label: '500', key: '500 Gms|9' },
      { label: '250', key: '250 Gms|12' },
      { label: '500', key: '500 Gms|12' },
    ],
    rows: [
      { label: 'NSG', brands: ['NSG AK-56'] },
      { label: 'AK-Gold', brands: ['AK-56 Gold'] },
      { label: 'AK-Platinum', brands: ['AK-56 Platinum Plus'] },
      { label: 'Tejas', brands: ['Tejas'] },
      { label: 'Panda Gold', brands: ['Panda Gold'] },
    ],
  },
  {
    title: 'Mtr.',
    cols: QTY,
    rows: [
      { label: 'Krishna 3/300 Mtr.', brands: ['Krishna'], at: '300 Mtr|3' },
      { label: 'Krishna 3/400 Mtr.', brands: ['Krishna'], at: '400 Mtr|3' },
      { label: 'Griffin 6/400 Mtr.', brands: ['Griffin'], at: '400 Mtr|6' },
      { label: 'Sidhnath 400 Mtr.', brands: ['Sidhnath', 'Siddhanath'], at: '400 Mtr|3' },
      { label: 'Challenge 6/400 Mtr.', brands: ['Challenge'], at: '400 Mtr|6' },
      { label: 'Chain 9/350 Mtr.', brands: ['Chain'], at: '350 Mtr|9' },
      { label: 'Rocket 4/500 Gms', brands: ['Rocket'], at: '500 Gms|4' },
    ],
  },
];

export interface SheetCell {
  skus: { sku: SkuOption; variant: string }[];
}
export interface SheetRow {
  label: string;
  cells: SheetCell[];
}
export interface SheetBlock {
  def: SheetBlockDef;
  rows: SheetRow[];
}
export interface KiteSheet {
  blocks: SheetBlock[];
  /** Products in no box, by company → group (Kite, Ready, Firki first). */
  others: { company: string; groups: { group: string; skus: SkuOption[] }[] }[];
}

/** Short label: "No.2", "Blk", "Lambi", "V Cone" (joined), or "" if none. */
function shortVariant(rest: string): string {
  const parts: string[] = [];
  const no = /no\.?\s*-?\s*(\d+)/i.exec(rest);
  if (no) parts.push(`No.${no[1]}`);
  if (/lambi/i.test(rest)) parts.push('Lambi');
  if (BLACK.test(rest)) parts.push('Blk');
  if (/v\s*cone/i.test(rest)) parts.push('V Cone');
  return parts.join(' ');
}

/** Full label: the code after the size, e.g. "1156 Black". */
function fullVariant(sku: SkuOption, rest: string): string {
  return (
    rest
      .replace(/^[.\s-]+/, '')
      .replace(/no\.?\s*-?\s*(\d+)/i, 'No.$1')
      .trim() || sku.sku_code
  );
}

export function buildKiteSheet(
  skus: SkuOption[],
  categoryOf: (s: SkuOption) => { company: string; group: string },
): KiteSheet {
  const parsed = skus.map((s) => ({ s, p: parseKiteName(s.design_name) }));
  const placed = new Set<string>();

  const blocks: SheetBlock[] = KITE_SHEET.map((def) => ({
    def,
    rows: def.rows.map((row) => {
      const brands = row.brands?.map((b) => b.toUpperCase());
      const cells = def.cols.map((col) => {
        const hits: { sku: SkuOption; variant: string; full: string }[] = [];
        for (const { s, p } of parsed) {
          if (row.name) {
            if (col.key === '*' && row.name.test(s.design_name)) {
              hits.push({ sku: s, variant: s.design_name, full: s.design_name });
            }
            continue;
          }
          if (!p || !brands?.includes(p.brand.toUpperCase())) continue;
          if (row.include && !row.include.test(s.design_name)) continue;
          if (row.exclude && row.exclude.test(s.design_name)) continue;
          let key = col.key === '*' ? (row.at ?? '') : col.key;
          if (row.cord !== undefined) {
            const [size] = key.split('|');
            key = `${size}|${row.cord}`;
          }
          const actual = `${p.size}|${p.cord}`;
          if (actual !== key && (row.cord !== undefined || !col.alt?.includes(actual))) continue;
          hits.push({
            sku: s,
            variant: shortVariant(p.rest),
            full: fullVariant(s, p.rest),
          });
        }
        hits.forEach((h) => placed.add(h.sku.id));
        // Short labels only if they tell the products in this box apart.
        const shorts = hits.map((h) => h.variant);
        const useShort = shorts.every((v) => v) && new Set(shorts).size === shorts.length;
        return {
          skus: hits.map((h) => ({ sku: h.sku, variant: useShort ? h.variant : h.full })),
        };
      });
      return { label: row.label, cells };
    }),
  }));

  const others = new Map<string, Map<string, SkuOption[]>>();
  // Kite / Ready / Firki always get a section, even before products exist.
  for (const c of ['Kite', 'Ready', 'Firki']) others.set(c, new Map());
  for (const s of skus) {
    if (placed.has(s.id)) continue;
    const { company, group } = categoryOf(s);
    const want = (company || '—').toUpperCase();
    const cKey =
      Array.from(others.keys()).find((k) => k.toUpperCase() === want) ?? (company || '—');
    const byGroup = others.get(cKey) ?? new Map<string, SkuOption[]>();
    const g = group || cKey;
    byGroup.set(g, [...(byGroup.get(g) ?? []), s]);
    others.set(cKey, byGroup);
  }

  const rank = (c: string) => {
    const i = AFTER_SHEET.indexOf(c.toUpperCase());
    return i < 0 ? AFTER_SHEET.length : i;
  };

  return {
    // Hide rows where no box has a product, and blocks left empty.
    blocks: blocks
      .map((b) => ({ ...b, rows: b.rows.filter((r) => r.cells.some((c) => c.skus.length > 0)) }))
      .filter((b) => b.rows.length > 0),
    others: Array.from(others.entries())
      .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]))
      .map(([company, byGroup]) => ({
        company,
        groups: Array.from(byGroup.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([group, list]) => ({
            group,
            skus: list.sort((x, y) => x.design_name.localeCompare(y.design_name)),
          })),
      })),
  };
}
