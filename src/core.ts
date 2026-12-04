export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };
export type ChartType = 'candles' | 'heikin' | 'hollow' | 'bars' | 'line' | 'area';
export type ThemeName = 'light' | 'dark' | 'night';
export interface SymbolInfo { id: string; name: string; dec: number; base: number }
export interface Timeframe { id: string; label: string; sec: number }
export interface Indicators { sma: boolean; ema: boolean; bb: boolean; rsi: boolean; macd: boolean }
export type Pt = { time: number; value: number };

export const SYMBOLS: SymbolInfo[] = [
  { id: 'BTCUSDT', name: 'Bitcoin', dec: 2, base: 65000 },
  { id: 'ETHUSDT', name: 'Ethereum', dec: 2, base: 3200 },
  { id: 'SOLUSDT', name: 'Solana', dec: 2, base: 150 },
  { id: 'BNBUSDT', name: 'BNB', dec: 2, base: 600 },
  { id: 'XRPUSDT', name: 'XRP', dec: 4, base: 0.6 },
  { id: 'ADAUSDT', name: 'Cardano', dec: 4, base: 0.5 },
  { id: 'DOGEUSDT', name: 'Dogecoin', dec: 5, base: 0.15 },
];

export const TIMEFRAMES: Timeframe[] = [
  { id: '1m', label: '1m', sec: 60 },
  { id: '5m', label: '5m', sec: 300 },
  { id: '15m', label: '15m', sec: 900 },
  { id: '30m', label: '30m', sec: 1800 },
  { id: '1h', label: '1h', sec: 3600 },
  { id: '4h', label: '4h', sec: 14400 },
  { id: '1d', label: '1D', sec: 86400 },
  { id: '1w', label: '1W', sec: 604800 },
];

export const PALETTES = {
  light: { bg: '#ffffff', text: '#131722', grid: '#eef0f3', border: '#d6dae0', up: '#089981', down: '#f23645', line: '#2962ff', cross: '#9598a1' },
  dark: { bg: '#131a26', text: '#d1d4dc', grid: '#1f2a3a', border: '#2b3649', up: '#26a69a', down: '#ef5350', line: '#4c8dff', cross: '#758696' },
  night: { bg: '#000000', text: '#b2b5be', grid: '#101010', border: '#222222', up: '#26a69a', down: '#ef5350', line: '#4c8dff', cross: '#555555' },
};

export function fmt(n: number, d: number): string {
  return n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function withAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

// ---------- Data: real (Binance public API, free, no key) with simulated fallback ----------
export async function fetchCandles(symbol: string, tf: string, limit = 500, signal?: AbortSignal): Promise<Candle[]> {
  const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${tf}&limit=${limit}`;
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const rows = (await r.json()) as (string | number)[][];
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('No data');
  return rows.map((k) => ({
    time: Math.floor(Number(k[0]) / 1000),
    open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5],
  }));
}

function mulberry(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulate(sym: SymbolInfo, sec: number, n = 500): Candle[] {
  let h = 7;
  for (const ch of sym.id + sec) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const rnd = mulberry(h);
  const sigma = Math.min(0.04, 0.0015 * Math.sqrt(sec / 60));
  const end = Math.floor(Date.now() / 1000 / sec) * sec;
  let price = sym.base;
  const out: Candle[] = [];
  for (let i = 0; i < n; i++) {
    const open = price;
    const close = open * (1 + (rnd() - 0.5) * 2 * sigma);
    const high = Math.max(open, close) * (1 + rnd() * sigma * 0.5);
    const low = Math.min(open, close) * (1 - rnd() * sigma * 0.5);
    out.push({ time: end - (n - 1 - i) * sec, open, high, low, close, volume: 1000 * (0.5 + rnd()) });
    price = close;
  }
  return out;
}

export function jiggle(c: Candle[]): Candle[] {
  if (!c.length) return c;
  const last = c[c.length - 1];
  const close = last.close * (1 + (Math.random() - 0.5) * 0.0015);
  const next = { ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close), volume: last.volume + Math.random() * 20 };
  return [...c.slice(0, -1), next];
}

export function mergeCandles(old: Candle[], fresh: Candle[]): Candle[] {
  const m = new Map<number, Candle>();
  old.forEach((c) => m.set(c.time, c));
  fresh.forEach((c) => m.set(c.time, c));
  return [...m.values()].sort((a, b) => a.time - b.time);
}

export function heikinAshi(c: Candle[]): Candle[] {
  const out: Candle[] = [];
  c.forEach((k, i) => {
    const close = (k.open + k.high + k.low + k.close) / 4;
    const open = i === 0 ? (k.open + k.close) / 2 : (out[i - 1].open + out[i - 1].close) / 2;
    out.push({ ...k, open, close, high: Math.max(k.high, open, close), low: Math.min(k.low, open, close) });
  });
  return out;
}

// ---------- Indicators ----------
export function sma(c: Candle[], n: number): Pt[] {
  const out: Pt[] = [];
  let sum = 0;
  for (let i = 0; i < c.length; i++) {
    sum += c[i].close;
    if (i >= n) sum -= c[i - n].close;
    if (i >= n - 1) out.push({ time: c[i].time, value: sum / n });
  }
  return out;
}

function emaVals(v: number[], n: number): number[] {
  const k = 2 / (n + 1);
  const out: number[] = [];
  v.forEach((x, i) => out.push(i === 0 ? x : x * k + out[i - 1] * (1 - k)));
  return out;
}

export function ema(c: Candle[], n: number): Pt[] {
  const e = emaVals(c.map((x) => x.close), n);
  return c.map((x, i) => ({ time: x.time, value: e[i] })).slice(n - 1);
}

export function bollinger(c: Candle[], n = 20, m = 2) {
  const upper: Pt[] = [], mid: Pt[] = [], lower: Pt[] = [];
  for (let i = n - 1; i < c.length; i++) {
    let s = 0;
    for (let j = i - n + 1; j <= i; j++) s += c[j].close;
    const mean = s / n;
    let v = 0;
    for (let j = i - n + 1; j <= i; j++) v += (c[j].close - mean) ** 2;
    const sd = Math.sqrt(v / n);
    mid.push({ time: c[i].time, value: mean });
    upper.push({ time: c[i].time, value: mean + m * sd });
    lower.push({ time: c[i].time, value: mean - m * sd });
  }
  return { upper, mid, lower };
}

export function rsi(c: Candle[], n = 14): Pt[] {
  if (c.length <= n) return [];
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) {
    const d = c[i].close - c[i - 1].close;
    g += Math.max(d, 0); l += Math.max(-d, 0);
  }
  g /= n; l /= n;
  const val = () => 100 - 100 / (1 + g / (l || 1e-9));
  const out: Pt[] = [{ time: c[n].time, value: val() }];
  for (let i = n + 1; i < c.length; i++) {
    const d = c[i].close - c[i - 1].close;
    g = (g * (n - 1) + Math.max(d, 0)) / n;
    l = (l * (n - 1) + Math.max(-d, 0)) / n;
    out.push({ time: c[i].time, value: val() });
  }
  return out;
}

export function macd(c: Candle[]) {
  const cl = c.map((x) => x.close);
  const f = emaVals(cl, 12), s = emaVals(cl, 26);
  const m = cl.map((_, i) => f[i] - s[i]);
  const sig = emaVals(m, 9);
  const start = 25;
  return c.slice(start).map((x, j) => {
    const i = j + start;
    return { time: x.time, macd: m[i], signal: sig[i], hist: m[i] - sig[i] };
  });
}

