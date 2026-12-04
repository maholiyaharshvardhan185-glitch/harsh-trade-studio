import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ColorType, CrosshairMode, createChart,
  type IChartApi, type ISeriesApi, type UTCTimestamp, type Time,
} from 'lightweight-charts';
import {
  PALETTES, fetchCandles, simulate, mergeCandles, jiggle, heikinAshi,
  sma, ema, bollinger, rsi, macd, fmt, withAlpha,
  type Candle, type ChartType, type ThemeName, type SymbolInfo, type Timeframe, type Indicators, type Pt,
} from '../lib/core';

export type Cmd = { name: 'in' | 'out' | 'reset' | 'latest'; n: number };
export type Tool = 'none' | 'hline' | 'trend';

interface Props {
  symbol: SymbolInfo;
  tf: Timeframe;
  chartType: ChartType;
  theme: ThemeName;
  volume: boolean;
  ind: Indicators;
  tool: Tool;
  clearSignal: number;
  cmd: Cmd;
}

type TrendPt = { time: number; price: number };
const DRAW_COLOR = '#ff9800';
const SUB_H = 0.2;

function tick(time: Time, type: number): string {
  const d = new Date((time as number) * 1000);
  if (type === 0) return String(d.getFullYear());
  if (type === 1) return d.toLocaleDateString(undefined, { month: 'short' });
  if (type === 2) return String(d.getDate());
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function makeFormatter(daily: boolean) {
  return (t: Time): string => {
    const d = new Date((t as number) * 1000);
    if (daily) return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
    return d.toLocaleString([], { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  };
}

const L = (a: Pt[]) => a.map((d) => ({ time: d.time as UTCTimestamp, value: d.value }));
const lineOpts = { lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false };

function showRecent(chart: IChartApi, n: number) {
  if (!n) return;
  chart.priceScale('right').applyOptions({ autoScale: true });
  chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 120), to: n + 5 });
}

export default function Chart({ symbol, tf, chartType, theme, volume, ind, tool, clearSignal, cmd }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainRef = useRef<ISeriesApi<any> | null>(null);
  const seriesRef = useRef<ISeriesApi<any>[]>([]);
  const fitRef = useRef(true);
  const toolRef = useRef<Tool>(tool);
  toolRef.current = tool;
  const hlines = useRef<number[]>([]);
  const trends = useRef<TrendPt[][]>([]);
  const pending = useRef<TrendPt | null>(null);

  const [candles, setCandles] = useState<Candle[]>([]);
  const [status, setStatus] = useState<'loading' | 'live' | 'simulated'>('loading');
  const [hover, setHover] = useState<number | null>(null);
  const [drawVer, setDrawVer] = useState(0);

  const byTime = useMemo(() => {
    const m = new Map<number, number>();
    candles.forEach((c, i) => m.set(c.time, i));
    return m;
  }, [candles]);
  const byTimeRef = useRef(byTime);
  byTimeRef.current = byTime;

  const indKey = JSON.stringify(ind);

  // 1. Create the chart once.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const p = PALETTES[theme];
    const chart = createChart(host, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: p.bg }, textColor: p.text, fontSize: 12 },
      grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: p.border },
      timeScale: { borderColor: p.border, rightOffset: 6, barSpacing: 8, minBarSpacing: 0.4, tickMarkFormatter: tick },
    });
    chartRef.current = chart;

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) return setHover(null);
      const i = byTimeRef.current.get(param.time as number);
      setHover(i === undefined ? null : i);
    });

    chart.subscribeClick((param) => {
      const t = toolRef.current;
      const main = mainRef.current;
      if (t === 'none' || !param.point || !main) return;
      const price = main.coordinateToPrice(param.point.y);
      if (price === null || price === undefined) return;
      if (t === 'hline') {
        hlines.current.push(price);
        main.createPriceLine({ price, color: DRAW_COLOR, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '' });
      } else if (param.time) {
        const pt = { time: param.time as number, price };
        if (!pending.current) {
          pending.current = pt;
        } else {
          const a = pending.current;
          pending.current = null;
          if (a.time !== pt.time) {
            const pair = a.time < pt.time ? [a, pt] : [pt, a];
            trends.current.push(pair);
            const s = chart.addLineSeries({ ...lineOpts, color: DRAW_COLOR, lineWidth: 2 });
            s.setData(pair.map((q) => ({ time: q.time as UTCTimestamp, value: q.price })));
            seriesRef.current.push(s);
          }
        }
      }
    });

    return () => {
      chart.remove();
      chartRef.current = null;
      mainRef.current = null;
      seriesRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { pending.current = null; }, [tool]);

  // 2. Theme colors.
  useEffect(() => {
    const p = PALETTES[theme];
    chartRef.current?.applyOptions({
      layout: { background: { type: ColorType.Solid, color: p.bg }, textColor: p.text },
      grid: { vertLines: { color: p.grid }, horzLines: { color: p.grid } },
      rightPriceScale: { borderColor: p.border },
      timeScale: { borderColor: p.border },
      crosshair: { vertLine: { color: p.cross }, horzLine: { color: p.cross } },
    });
  }, [theme]);

  // 3. Time axis format.
  useEffect(() => {
    chartRef.current?.applyOptions({
      localization: { timeFormatter: makeFormatter(tf.sec >= 86400) },
      timeScale: { timeVisible: tf.sec < 86400, secondsVisible: false },
    });
  }, [tf.sec]);

  // 4. Load data when symbol / timeframe changes (real first, simulated fallback).
  useEffect(() => {
    let alive = true;
    const ac = new AbortController();
    setStatus('loading');
    setHover(null);
    fitRef.current = true;
    fetchCandles(symbol.id, tf.id, 500, ac.signal)
      .then((d) => { if (alive) { setCandles(d); setStatus('live'); } })
      .catch(() => { if (alive) { setCandles(simulate(symbol, tf.sec)); setStatus('simulated'); } });
    return () => { alive = false; ac.abort(); };
  }, [symbol.id, tf.id]);

  // 5. Keep updating the latest candle.
  useEffect(() => {
    if (status === 'loading') return;
    const id = setInterval(async () => {
      try {
        if (status === 'live') {
          const last = await fetchCandles(symbol.id, tf.id, 3);
          setCandles((prev) => mergeCandles(prev, last));
        } else {
          setCandles((prev) => jiggle(prev));
        }
      } catch { /* ignore a failed refresh */ }
    }, status === 'live' ? 5000 : 1500);
    return () => clearInterval(id);
  }, [status, symbol.id, tf.id]);

  // 6. Clear drawings.
  useEffect(() => {
    if (clearSignal === 0) return;
    hlines.current = [];
    trends.current = [];
    pending.current = null;
    setDrawVer((v) => v + 1);
  }, [clearSignal]);

  // 7. (Re)build all series.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || candles.length === 0) return;
    const p = PALETTES[theme];
    const range = chart.timeScale().getVisibleLogicalRange();
    seriesRef.current.forEach((s) => chart.removeSeries(s));
    seriesRef.current = [];
    if (mainRef.current) { chart.removeSeries(mainRef.current); mainRef.current = null; }

    const add = <T extends ISeriesApi<any>>(s: T): T => { seriesRef.current.push(s); return s; };
    const priceFormat = { type: 'price' as const, precision: symbol.dec, minMove: 1 / Math.pow(10, symbol.dec) };
    const disp = chartType === 'heikin' ? heikinAshi(candles) : candles;
    const ohlc = disp.map((c) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close }));
    const closes = disp.map((c) => ({ time: c.time as UTCTimestamp, value: c.close }));

    let main: ISeriesApi<any>;
    if (chartType === 'line') {
      main = chart.addLineSeries({ color: p.line, lineWidth: 2, priceFormat });
      main.setData(closes);
    } else if (chartType === 'area') {
      main = chart.addAreaSeries({ lineColor: p.line, lineWidth: 2, topColor: withAlpha(p.line, 0.35), bottomColor: withAlpha(p.line, 0.02), priceFormat });
      main.setData(closes);
    } else if (chartType === 'bars') {
      main = chart.addBarSeries({ upColor: p.up, downColor: p.down, priceFormat });
      main.setData(ohlc);
    } else if (chartType === 'hollow') {
      main = chart.addCandlestickSeries({
        upColor: 'rgba(0,0,0,0)', downColor: p.down, borderVisible: true,
        borderUpColor: p.up, borderDownColor: p.down, wickUpColor: p.up, wickDownColor: p.down, priceFormat,
      });
      main.setData(ohlc);
    } else {
      main = chart.addCandlestickSeries({
        upColor: p.up, downColor: p.down, borderVisible: false, wickUpColor: p.up, wickDownColor: p.down, priceFormat,
      });
      main.setData(ohlc);
    }
    mainRef.current = main;

    // Layout: sub-panels (MACD, RSI) share the bottom of the chart.
    const subs = (ind.macd ? 1 : 0) + (ind.rsi ? 1 : 0);
    const bottomReserved = subs * SUB_H;
    chart.priceScale('right').applyOptions({ scaleMargins: { top: 0.06, bottom: bottomReserved + (volume ? 0.18 : 0.05) } });

    if (volume) {
      const v = add(chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: 'vol', lastValueVisible: false, priceLineVisible: false }));
      v.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, value: c.volume, color: withAlpha(c.close >= c.open ? p.up : p.down, 0.5) })));
      chart.priceScale('vol').applyOptions({ scaleMargins: { top: 1 - bottomReserved - 0.15, bottom: bottomReserved } });
    }

    if (ind.sma) add(chart.addLineSeries({ ...lineOpts, color: '#f5a623', lineWidth: 2 })).setData(L(sma(candles, 20)));
    if (ind.ema) add(chart.addLineSeries({ ...lineOpts, color: '#2196f3', lineWidth: 2 })).setData(L(ema(candles, 50)));
    if (ind.bb) {
      const b = bollinger(candles, 20, 2);
      add(chart.addLineSeries({ ...lineOpts, color: '#9c27b0', lineWidth: 1 })).setData(L(b.upper));
      add(chart.addLineSeries({ ...lineOpts, color: '#9c27b0', lineWidth: 1, lineStyle: 2 })).setData(L(b.mid));
      add(chart.addLineSeries({ ...lineOpts, color: '#9c27b0', lineWidth: 1 })).setData(L(b.lower));
    }

    let slot = 0;
    const region = (k: number) => ({ top: 1 - (k + 1) * SUB_H + 0.03, bottom: k * SUB_H });
    if (ind.macd) {
      const m = macd(candles);
      const id = 'macd';
      const hist = add(chart.addHistogramSeries({ priceScaleId: id, lastValueVisible: false, priceLineVisible: false }));
      hist.setData(m.map((x) => ({ time: x.time as UTCTimestamp, value: x.hist, color: x.hist >= 0 ? withAlpha(p.up, 0.7) : withAlpha(p.down, 0.7) })));
      add(chart.addLineSeries({ ...lineOpts, priceScaleId: id, color: '#2196f3', lineWidth: 1 })).setData(m.map((x) => ({ time: x.time as UTCTimestamp, value: x.macd })));
      add(chart.addLineSeries({ ...lineOpts, priceScaleId: id, color: '#ff9800', lineWidth: 1 })).setData(m.map((x) => ({ time: x.time as UTCTimestamp, value: x.signal })));
      chart.priceScale(id).applyOptions({ scaleMargins: region(slot) });
      slot++;
    }
    if (ind.rsi) {
      const id = 'rsi';
      const r = add(chart.addLineSeries({ ...lineOpts, priceScaleId: id, color: '#7e57c2', lineWidth: 2 }));
      r.setData(L(rsi(candles, 14)));
      [70, 30].forEach((lv) => r.createPriceLine({ price: lv, color: p.cross, lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: '' }));
      chart.priceScale(id).applyOptions({ scaleMargins: region(slot) });
      slot++;
    }

    // Restore drawings.
    hlines.current.forEach((price) => main.createPriceLine({ price, color: DRAW_COLOR, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '' }));
    trends.current.forEach((pair) => {
      const s = add(chart.addLineSeries({ ...lineOpts, color: DRAW_COLOR, lineWidth: 2 }));
      s.setData(pair.map((q) => ({ time: q.time as UTCTimestamp, value: q.price })));
    });

    if (fitRef.current) {
      showRecent(chart, candles.length);
      fitRef.current = false;
    } else if (range) {
      chart.timeScale().setVisibleLogicalRange(range);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, chartType, theme, volume, indKey, symbol.dec, drawVer]);

  // 8. Zoom / reset commands.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || cmd.n === 0) return;
    const ts = chart.timeScale();
    if (cmd.name === 'reset') { showRecent(chart, candles.length); return; }
    if (cmd.name === 'latest') { ts.scrollToRealTime(); return; }
    const r = ts.getVisibleLogicalRange();
    if (!r) return;
    const mid = (r.from + r.to) / 2;
    const half = ((r.to - r.from) / 2) * (cmd.name === 'in' ? 0.7 : 1.4);
    ts.setVisibleLogicalRange({ from: mid - half, to: mid + half });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmd.n]);

  const idx = hover !== null && hover < candles.length ? hover : candles.length - 1;
  const c = candles[idx];
  const prev = candles[idx - 1];
  const base = c ? (prev ? prev.close : c.open) : 1;
  const change = c ? c.close - base : 0;
  const pct = c ? (change / base) * 100 : 0;
  const dir = change >= 0 ? 'up' : 'down';
  const d = symbol.dec;

  return (
    <div className="chart-box">
      <div className="chart-host" ref={hostRef} />
      <div className="legend">
        <div>
          <b>{symbol.id}</b> · {tf.label}{' '}
          <span className={`badge ${status}`}>
            {status === 'live' ? 'LIVE · Binance' : status === 'simulated' ? 'SIMULATED DATA' : 'LOADING…'}
          </span>
        </div>
        {c && (
          <div className="ohlc">
            <span>O <b className={dir}>{fmt(c.open, d)}</b></span>
            <span>H <b className={dir}>{fmt(c.high, d)}</b></span>
            <span>L <b className={dir}>{fmt(c.low, d)}</b></span>
            <span>C <b className={dir}>{fmt(c.close, d)}</b></span>
            <span className={dir}>{change >= 0 ? '+' : ''}{fmt(change, d)} ({pct >= 0 ? '+' : ''}{pct.toFixed(2)}%)</span>
          </div>
        )}
      </div>
    </div>
  );
}

