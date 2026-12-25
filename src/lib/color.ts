import { MARK_CONTRAST } from '../config/kinds';

// 自訂螢光筆顏色的對比計算（WCAG 2.2）。使用者用調色盤挑一個顏色，這裡保留色相與飽和度，
// 只調亮度，分別找出淺色與深色模式都合格、而且離挑的顏色最近的版本。
// 合格的條件和色板一樣（見 scripts/check-contrast.mjs）：文字 4.5:1，時間條把手與重疊框 3:1。

export const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

const rgbOf = (hex: string): [number, number, number] => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

function luminance(hex: string): number {
  const [r, g, b] = rgbOf(hex).map(v => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** 這個顏色當螢光筆底色，在 mode 模式下是否合格 */
export function markPasses(hex: string, mode: 'light' | 'dark'): boolean {
  const c = MARK_CONTRAST[mode];
  return contrast(c.text, hex) >= 4.5 && contrast(c.ink, hex) >= 3 && contrast(c.danger, hex) >= 3;
}

function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = rgbOf(hex).map(v => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function fromHsl(h: number, s: number, l: number): string {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const ch = (t: number) => {
    t = (t + 1) % 1;
    const v = t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
    return Math.round(v * 255).toString(16).padStart(2, '0');
  };
  return `#${ch(h + 1 / 3)}${ch(h)}${ch(h - 1 / 3)}`;
}

/**
 * 調整亮度直到合格：淺色模式的字是深色，所以往亮調；深色模式的字是淺色，往暗調。
 * 原本就合格的照原樣回傳。亮度越往那一邊對比越高，所以用二分法找最接近原色的那一點
 */
export function fitMark(hex: string, mode: 'light' | 'dark'): string {
  const c = hex.toLowerCase();
  if (markPasses(c, mode)) return c;
  const [h, s, l] = toHsl(c);
  let bad = l;
  let good = mode === 'light' ? 1 : 0;
  for (let i = 0; i < 20; i++) {
    const mid = (bad + good) / 2;
    if (markPasses(fromHsl(h, s, mid), mode)) good = mid;
    else bad = mid;
  }
  return fromHsl(h, s, good);
}
