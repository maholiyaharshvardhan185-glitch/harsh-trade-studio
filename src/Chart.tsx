
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ColorType,
  CrosshairMode,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
  type Time,
} from 'lightweight-charts';

import {
  PALETTES,
  fetchCandles,
  simulate,
  mergeCandles,
  jiggle,
  heikinAshi,
  sma,
  ema,
  bollinger,
  rsi,
  macd,
  fmt,
  withAlpha,
  type Candle,
  type ChartType,
  type ThemeName,
  type SymbolInfo,
  type Timeframe,
  type Indicators,
  type Pt,
} from './core';

export type Cmd = {
  name: 'in' | 'out' | 'reset' | 'latest';
  n: number;
};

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

type TrendPt = {
  time: number;
  price: number;
};

const DRAW_COLOR = '#ff9800';
const SUB_H = 0.2;

const lineOpts = {
  lastValueVisible: false,
  priceLineVisible: false,
  crosshairMarkerVisible: false,
};

const L = (items: Pt[]) =>
  items.map((item: Pt) => ({
    time: item.time as UTCTimestamp,
    value: item.value,
  }));

function tick(time: Time, type: number): string {
  const d = new Date((time as number) * 1000);

  if (type === 0) return String(d.getFullYear());

  if (type === 1) {
    return d.toLocaleDateString(undefined, { month: 'short' });
  }

  if (type === 2) return String(d.getDate());

  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function makeFormatter(daily: boolean) {
  return (time: Time): string => {
    const d = new Date((time as number) * 1000);

    if (daily) {
      return d.toLocaleDateString(undefined, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    }

    return d.toLocaleString(undefined, {
      day: '2-digit',
      month: 'short',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  };
}

function showRecent(chart: IChartApi, count: number) {
  if (!count) return;

  chart.priceScale('right').applyOptions({
    autoScale: true,
  });

  chart.timeScale().setVisibleLogicalRange({
    from: Math.max(0, count - 120),
    to: count + 5,
  });
}

export default function Chart({
  symbol,
  tf,
  chartType,
  theme,
  volume,
  ind,
  tool,
  clearSignal,
  cmd,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainRef = useRef<ISeriesApi<any> | null>(null);
  const seriesRef = useRef<ISeriesApi<any>[]>([]);

  const toolRef = useRef(tool);
  const fitRef = useRef(true);

  const hlines = useRef<number[]>([]);
  const trends = useRef<TrendPt[][]>([]);
  const pending = useRef<TrendPt | null>(null);

  const [candles, setCandles] = useState<Candle[]>([]);
  const [status, setStatus] = useState<
    'loading' | 'live' | 'simulated'
  >('loading');

  const [hover, setHover] = useState<number | null>(null);
  const [drawVer, setDrawVer] = useState(0);

  toolRef.current = tool;

  const byTime = useMemo(() => {
    const map = new Map<number, number>();

    candles.forEach((candle: Candle, index: number) => {
      map.set(candle.time, index);
    });

    return map;
  }, [candles]);

  const byTimeRef = useRef(byTime);
  byTimeRef.current = byTime;

  const indKey = JSON.stringify(ind);

  // Create chart
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const p = PALETTES[theme];

    const chart = createChart(host, {
      autoSize: true,

      layout: {
        background: {
          type: ColorType.Solid,
          color: p.bg,
        },
        textColor: p.text,
        fontSize: 12,
      },

      grid: {
        vertLines: { color: p.grid },
        horzLines: { color: p.grid },
      },

      crosshair: {
        mode: CrosshairMode.Normal,
      },

      rightPriceScale: {
        borderColor: p.border,
      },

      timeScale: {
        borderColor: p.border,
        rightOffset: 6,
        barSpacing: 8,
        minBarSpacing: 0.4,
        tickMarkFormatter: tick,
      },
    });

    chartRef.current = chart;

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHover(null);
        return;
      }

      const index = byTimeRef.current.get(
        param.time as number
      );

      setHover(index === undefined ? null : index);
    });

    chart.subscribeClick((param) => {
      const currentTool = toolRef.current;
      const main = mainRef.current;

      if (
        currentTool === 'none' ||
        !param.point ||
        !main
      ) {
        return;
      }

      const price = main.coordinateToPrice(param.point.y);

      if (price === null || price === undefined) return;

      if (currentTool === 'hline') {
        hlines.current.push(price);

        main.createPriceLine({
          price,
          color: DRAW_COLOR,
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: true,
          title: '',
        });

        return;
      }

      if (param.time) {
        const point = {
          time: param.time as number,
          price,
        };

        if (!pending.current) {
          pending.current = point;
          return;
        }

        const first = pending.current;
        pending.current = null;

        if (first.time === point.time) return;

        const pair: TrendPt[] =
          first.time < point.time
            ? [first, point]
            : [point, first];

        trends.current.push(pair);
        setDrawVer((v) => v + 1);
      }
    });

    return () => {
      chart.remove();
      chartRef.current = null;
      mainRef.current = null;
      seriesRef.current = [];
    };
  }, []);

  // Reset pending drawing point when tool changes
  useEffect(() => {
    pending.current = null;
  }, [tool]);

  // Theme update
  useEffect(() => {
    const p = PALETTES[theme];

    chartRef.current?.applyOptions({
      layout: {
        background: {
          type: ColorType.Solid,
          color: p.bg,
        },
        textColor: p.text,
      },

      grid: {
        vertLines: { color: p.grid },
        horzLines: { color: p.grid },
      },

      rightPriceScale: {
        borderColor: p.border,
      },

      timeScale: {
        borderColor: p.border,
      },

      crosshair: {
        vertLine: { color: p.cross },
        horzLine: { color: p.cross },
      },
    });
  }, [theme]);

  // Timeframe formatting
  useEffect(() => {
    chartRef.current?.applyOptions({
      localization: {
        timeFormatter: makeFormatter(tf.sec >= 86400),
      },

      timeScale: {
        timeVisible: tf.sec < 86400,
        secondsVisible: false,
      },
    });
  }, [tf.sec]);

  // Fetch market data
  useEffect(() => {
    let alive = true;

    const controller = new AbortController();

    setStatus('loading');
    setHover(null);
    fitRef.current = true;

    fetchCandles(
      symbol.id,
      tf.id,
      500,
      controller.signal
    )
      .then((data: Candle[]) => {
        if (!alive) return;

        setCandles(data);
        setStatus('live');
      })
      .catch(() => {
        if (!alive) return;

        setCandles(simulate(symbol, tf.sec));
        setStatus('simulated');
      });

    return () => {
      alive = false;
      controller.abort();
    };
  }, [symbol.id, tf.id]);

  // Refresh market data
  useEffect(() => {
    if (status === 'loading') return;

    let alive = true;

    const refresh = async () => {
      try {
        if (status === 'live') {
          const controller = new AbortController();

          const latest = await fetchCandles(
            symbol.id,
            tf.id,
            3,
            controller.signal
          );

          if (alive) {
            setCandles((previous) =>
              mergeCandles(previous, latest)
            );
          }
        } else {
          if (alive) {
            setCandles((previous) => jiggle(previous));
          }
        }
      } catch {
        // Ignore temporary network errors.
      }
    };

    const interval = window.setInterval(
      refresh,
      status === 'live' ? 5000 : 1500
    );

    return () => {
      alive = false;
      window.clearInterval(interval);
    };
  }, [status, symbol.id, tf.id]);

  // Clear drawings
  useEffect(() => {
    if (clearSignal === 0) return;

    hlines.current = [];
    trends.current = [];
    pending.current = null;

    setDrawVer((v) => v + 1);
  }, [clearSignal]);

  // Render chart and indicators
  useEffect(() => {
    const chart = chartRef.current;

    if (!chart || candles.length === 0) return;

    const p = PALETTES[theme];

    const range = chart.timeScale().getVisibleLogicalRange();

    seriesRef.current.forEach((series) => {
      chart.removeSeries(series);
    });

    seriesRef.current = [];

    if (mainRef.current) {
      chart.removeSeries(mainRef.current);
      mainRef.current = null;
    }

    const add = <T extends ISeriesApi<any>>(series: T): T => {
      seriesRef.current.push(series);
      return series;
    };

    const priceFormat = {
      type: 'price' as const,
      precision: symbol.dec,
      minMove: 1 / Math.pow(10, symbol.dec),
    };

    const display =
      chartType === 'heikin'
        ? heikinAshi(candles)
        : candles;

    const ohlc = display.map((candle: Candle) => ({
      time: candle.time as UTCTimestamp,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
    }));

    const closes = display.map((candle: Candle) => ({
      time: candle.time as UTCTimestamp,
      value: candle.close,
    }));

    let main: ISeriesApi<any>;

    if (chartType === 'line') {
      main = chart.addLineSeries({
        color: p.line,
        lineWidth: 2,
        priceFormat,
      });

      main.setData(closes);
    } else if (chartType === 'area') {
      main = chart.addAreaSeries({
        lineColor: p.line,
        lineWidth: 2,
        topColor: withAlpha(p.line, 0.35),
        bottomColor: withAlpha(p.line, 0.02),
        priceFormat,
      });

      main.setData(closes);
    } else if (chartType === 'bars') {
      main = chart.addBarSeries({
        upColor: p.up,
        downColor: p.down,
        priceFormat,
      });

      main.setData(ohlc);
    } else if (chartType === 'hollow') {
      main = chart.addCandlestickSeries({
        upColor: 'rgba(0,0,0,0)',
        downColor: p.down,
        borderVisible: true,
        borderUpColor: p.up,
        borderDownColor: p.down,
        wickUpColor: p.up,
        wickDownColor: p.down,
        priceFormat,
      });

      main.setData(ohlc);
    } else {
      main = chart.addCandlestickSeries({
        upColor: p.up,
        downColor: p.down,
        borderVisible: false,
        wickUpColor: p.up,
        wickDownColor: p.down,
        priceFormat,
      });

      main.setData(ohlc);
    }

    mainRef.current = main;

    const subs =
      (ind.macd ? 1 : 0) +
      (ind.rsi ? 1 : 0);

    const bottomReserved = subs * SUB_H;

    chart.priceScale('right').applyOptions({
      scaleMargins: {
        top: 0.06,
        bottom:
          bottomReserved +
          (volume ? 0.18 : 0.05),
      },
    });

    // Volume
    if (volume) {
      const volumeSeries = add(
        chart.addHistogramSeries({
          priceFormat: { type: 'volume' },
          priceScaleId: 'vol',
          lastValueVisible: false,
          priceLineVisible: false,
        })
      );

      volumeSeries.setData(
        candles.map((candle: Candle) => ({
          time: candle.time as UTCTimestamp,
          value: candle.volume,
          color: withAlpha(
            candle.close >= candle.open ? p.up : p.down,
            0.5
          ),
        }))
      );

      chart.priceScale('vol').applyOptions({
        scaleMargins: {
          top: 1 - bottomReserved - 0.15,
          bottom: bottomReserved,
        },
      });
    }

    // SMA
    if (ind.sma) {
      add(
        chart.addLineSeries({
          ...lineOpts,
          color: '#f5a623',
          lineWidth: 2,
          priceFormat,
        })
      ).setData(L(sma(candles, 20)));
    }

    // EMA
    if (ind.ema) {
      add(
        chart.addLineSeries({
          ...lineOpts,
          color: '#2196f3',
          lineWidth: 2,
          priceFormat,
        })
      ).setData(L(ema(candles, 50)));
    }

    // Bollinger Bands
    if (ind.bb) {
      const bands = bollinger(candles, 20, 2);

      add(
        chart.addLineSeries({
          ...lineOpts,
          color: '#9c27b0',
          lineWidth: 1,
          priceFormat,
        })
      ).setData(L(bands.upper));

      add(
        chart.addLineSeries({
          ...lineOpts,
          color: '#9c27b0',
          lineWidth: 1,
          lineStyle: 2,
          priceFormat,
        })
      ).setData(L(bands.mid));

      add(
        chart.addLineSeries({
          ...lineOpts,
          color: '#9c27b0',
          lineWidth: 1,
          priceFormat,
        })
      ).setData(L(bands.lower));
    }

    let slot = 0;

    const region = (index: number) => ({
      top: 1 - (index + 1) * SUB_H + 0.03,
      bottom: index * SUB_H,
    });

    // MACD
    if (ind.macd) {
      const values = macd(candles);
      const id = 'macd';

      const histogram = add(
        chart.addHistogramSeries({
          priceScaleId: id,
          lastValueVisible: false,
          priceLineVisible: false,
        })
      );

      histogram.setData(
        values.map((item: any) => ({
          time: item.time as UTCTimestamp,
          value: item.hist,
          color: item.hist >= 0
            ? withAlpha(p.up, 0.7)
            : withAlpha(p.down, 0.7),
        }))
      );

      add(
        chart.addLineSeries({
          ...lineOpts,
          priceScaleId: id,
          color: '#2196f3',
          lineWidth: 1,
        })
      ).setData(
        values.map((item: any) => ({
          time: item.time as UTCTimestamp,
          value: item.macd,
        }))
      );

      add(
        chart.addLineSeries({
          ...lineOpts,
          priceScaleId: id,
          color: '#ff9800',
          lineWidth: 1,
        })
      ).setData(
        values.map((item: any) => ({
          time: item.time as UTCTimestamp,
          value: item.signal,
        }))
      );

      chart.priceScale(id).applyOptions({
        scaleMargins: region(slot),
      });

      slot++;
    }

    // RSI
    if (ind.rsi) {
      const id = 'rsi';

      const rsiSeries = add(
        chart.addLineSeries({
          ...lineOpts,
          priceScaleId: id,
          color: '#7e57c2',
          lineWidth: 2,
        })
      );

      rsiSeries.setData(L(rsi(candles, 14)));

      [70, 30].forEach((level) => {
        rsiSeries.createPriceLine({
          price: level,
          color: p.cross,
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: false,
          title: '',
        });
      });

      chart.priceScale(id).applyOptions({
        scaleMargins: region(slot),
      });

      slot++;
    }

    // Restore drawings after chart refresh
    hlines.current.forEach((price) => {
      main.createPriceLine({
        price,
        color: DRAW_COLOR,
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: '',
      });
    });

    trends.current.forEach((pair) => {
      const series = add(
        chart.addLineSeries({
          ...lineOpts,
          color: DRAW_COLOR,
          lineWidth: 2,
        })
      );

      series.setData(
        pair.map((point) => ({
          time: point.time as UTCTimestamp,
          value: point.price,
        }))
      );
    });

    if (fitRef.current) {
      showRecent(chart, candles.length);
      fitRef.current = false;
    } else if (range) {
      chart.timeScale().setVisibleLogicalRange(range);
    }
  }, [
    candles,
    chartType,
    theme,
    volume,
    indKey,
    symbol.dec,
    drawVer,
  ]);

  // Zoom controls
  useEffect(() => {
    const chart = chartRef.current;

    if (!chart || cmd.n === 0) return;

    const timeScale = chart.timeScale();

    if (cmd.name === 'reset') {
      showRecent(chart, candles.length);
      return;
    }

    if (cmd.name === 'latest') {
      timeScale.scrollToRealTime();
      return;
    }

    const range = timeScale.getVisibleLogicalRange();

    if (!range) return;

    const mid = (range.from + range.to) / 2;

    const half =
      ((range.to - range.from) / 2) *
      (cmd.name === 'in' ? 0.7 : 1.4);

    timeScale.setVisibleLogicalRange({
      from: mid - half,
      to: mid + half,
    });
  }, [cmd.n]);

  // OHLC information
  const index =
    hover !== null && hover < candles.length
      ? hover
      : candles.length - 1;

  const candle = candles[index];
  const previous = candles[index - 1];

  const base = candle
    ? previous
      ? previous.close
      : candle.open
    : 1;

  const change = candle
    ? candle.close - base
    : 0;

  const percent = candle
    ? (change / base) * 100
    : 0;

  const direction = change >= 0 ? 'up' : 'down';

  return (
    <div className="chart-box">
      <div
        className="chart-host"
        ref={hostRef}
      />

      <div className="legend">
        <div>
          <b>{symbol.id}</b> · {tf.label}{' '}

          <span className={`badge ${status}`}>
            {status === 'live'
              ? 'LIVE · Binance'
              : status === 'simulated'
                ? 'SIMULATED DATA'
                : 'LOADING…'}
          </span>
        </div>

        {candle && (
          <div className="ohlc">
            <span>
              O <b className={direction}>
                {fmt(candle.open, symbol.dec)}
              </b>
            </span>

            <span>
              H <b className={direction}>
                {fmt(candle.high, symbol.dec)}
              </b>
            </span>

            <span>
              L <b className={direction}>
                {fmt(candle.low, symbol.dec)}
              </b>
            </span>

            <span>
              C <b className={direction}>
                {fmt(candle.close, symbol.dec)}
              </b>
            </span>

            <span className={direction}>
              {change >= 0 ? '+' : ''}
              {fmt(change, symbol.dec)}
              {' '}({percent >= 0 ? '+' : ''}
              {percent.toFixed(2)}%)
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
