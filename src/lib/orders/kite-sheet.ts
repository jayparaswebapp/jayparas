import type { SkuOption } from '@/app/(app)/billing/invoices/invoice-form';
import { parseKiteName } from './order-pad';

/**
 * The paper "Kitethread Order Form" (A4) as data. Each box is linked to
 * products by brand + cord + size taken from the product name, e.g.
 * "24 Carat 9/900 Mtr. 540B" → brand 24 Carat, 9 cord, 900 Mtr.
 * A product can show in more than one box (it's the same qty everywhere).
 * Products in no box are listed under "Other items".
 */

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

const cords = (size: string, label: string) => ({
  label,
  span: 3,
  cols: [6, 9, 12].map((c) => ({ label: String(c), key: `${size}|${c}` })),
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
  {
    title: 'Fibre',
    cols: QTY,
    rows: [
      { label: 'Nani Button', name: /nani\s*button/i },
      { label: 'Moti Button', name: /moti\s*button/i },
      { label: '500 16-Pat', name: /16[\s-]*pat.*\b500\b|\b500\b.*16[\s-]*pat/i },
      { label: '1000 NV', name: /\bnv\b.*1000|1000.*\bnv\b/i },
      { label: '1000 16-Pat', name: /16[\s-]*pat.*1000|1000.*16[\s-]*pat/i },
      { label: '2500 16-Pat', name: /16[\s-]*pat.*2500|2500.*16[\s-]*pat/i },
      { label: '5000 16-Pat', name: /16[\s-]*pat.*5000|5000.*16[\s-]*pat/i },
      { label: '5 Wood', name: /\b5\s*wood/i },
      { label: '5 Steel', name: /\b5\s*steel/i },
    ],
  },
  {
    title: 'Khali',
    cols: QTY,
    rows: [
      { label: '3.5 Un. Print', name: /3\.5\s*un/i },
      { label: '4 Un. Amba', name: /4\s*un\.?\s*amba/i },
      { label: '4 Un. Baval', name: /4\s*un\.?\s*baval/i },
      { label: '4 Amba', name: /^4\s*amba/i },
      { label: '4 Baval', name: /^4\s*baval/i },
      { label: '5 Amba', name: /^5\s*amba/i },
      { label: '5 Baval', name: /^5\s*baval/i },
      { label: '4 Fibre Wood', name: /4\s*fibre\s*wood/i },
      { label: '4 Fibre Steel', name: /4\s*fibre\s*steel/i },
    ],
  },
  {
    title: 'Ready',
    cols: QTY,
    rows: [
      { label: 'Spoke', name: /spoke/i },
      { label: 'Alu. Small', name: /alu\w*\.?\s*(small|nani)/i },
      { label: 'Alu. Medium', name: /alu\w*\.?\s*medi/i },
      { label: 'Alu. Big', name: /alu\w*\.?\s*big/i },
      { label: 'Guddi', name: /guddi/i },
      { label: 'Bulbul', name: /^pl\s+bulbul$/i },
      { label: 'Lambi Virgin', name: /lambi\s*virgin/i },
      { label: '300 Mtr', name: /^300\s*mtr/i },
      { label: '300 Bhagwan', name: /bhagwan/i },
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
  /** Products in no box, by group name. */
  others: { group: string; skus: SkuOption[] }[];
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

export function buildKiteSheet(skus: SkuOption[], groupName: (s: SkuOption) => string): KiteSheet {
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
          if (`${p.size}|${p.cord}` !== key) continue;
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

  const others = new Map<string, SkuOption[]>();
  for (const s of skus) {
    if (placed.has(s.id)) continue;
    const g = groupName(s) || '—';
    others.set(g, [...(others.get(g) ?? []), s]);
  }

  return {
    blocks,
    others: Array.from(others.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([group, list]) => ({
        group,
        skus: list.sort((a, b) => a.design_name.localeCompare(b.design_name)),
      })),
  };
}
