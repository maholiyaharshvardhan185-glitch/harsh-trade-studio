
import { useEffect, useState } from 'react';
import Chart, { type Cmd, type Tool } from './Chart';
import Watchlist from './components/Watchlist';
import {
  SYMBOLS,
  TIMEFRAMES,
  type ChartType,
  type ThemeName,
  type Indicators,
} from './core';

const THEME_COLORS: Record<ThemeName, string> = {
  light: '#ffffff',
  dark: '#131a26',
  night: '#000000',
};

const CHART_TYPES: { id: ChartType; label: string }[] = [
  { id: 'candles', label: 'Candlestick' },
  { id: 'heikin', label: 'Heikin Ashi' },
  { id: 'hollow', label: 'Hollow Candles' },
  { id: 'bars', label: 'Bars' },
  { id: 'line', label: 'Line' },
  { id: 'area', label: 'Area' },
];

const IND_LIST: { id: keyof Indicators; label: string }[] = [
  { id: 'sma', label: 'SMA (20)' },
  { id: 'ema', label: 'EMA (50)' },
  { id: 'bb', label: 'Bollinger Bands (20, 2)' },
  { id: 'rsi', label: 'RSI (14)' },
  { id: 'macd', label: 'MACD (12, 26, 9)' },
];

function load(): Record<string, any> {
  try {
    return JSON.parse(localStorage.getItem('hts-settings') || '{}');
  } catch {
    return {};
  }
}

export default function App() {
  const saved = load();

  const [theme, setTheme] = useState<ThemeName>(saved.theme ?? 'dark');
  const [tfId, setTfId] = useState<string>(saved.tfId ?? '15m');
  const [chartType, setChartType] = useState<ChartType>(
    saved.chartType ?? 'candles'
  );
  const [volume, setVolume] = useState<boolean>(saved.volume ?? true);
  const [ind, setInd] = useState<Indicators>(
    saved.ind ?? {
      sma: false,
      ema: true,
      bb: false,
      rsi: false,
      macd: false,
    }
  );

  const [layout, setLayout] = useState<1 | 2 | 4>(
    saved.layout ?? 1
  );

  const [symbols, setSymbols] = useState<string[]>(
    saved.symbols ?? ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT']
  );

  const [active, setActive] = useState(0);
  const [tool, setTool] = useState<Tool>('none');
  const [clearSignal, setClearSignal] = useState(0);

  const [cmd, setCmd] = useState<Cmd>({
    name: 'reset',
    n: 0,
  });

  const [watchOpen, setWatchOpen] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);

    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_COLORS[theme]);

    try {
      localStorage.setItem(
        'hts-settings',
        JSON.stringify({
          theme,
          tfId,
          chartType,
          volume,
          ind,
          layout,
          symbols,
        })
      );
    } catch {
      // Storage may be blocked.
    }
  }, [theme, tfId, chartType, volume, ind, layout, symbols]);

  const tf =
    TIMEFRAMES.find((t) => t.id === tfId) ?? TIMEFRAMES[2];

  const send = (name: Cmd['name']) => {
    setCmd((c) => ({
      name,
      n: c.n + 1,
    }));
  };

  const setSymbolAt = (i: number, id: string) => {
    setSymbols((s) =>
      s.map((x, k) => (k === i ? id : x))
    );
  };

  const shown = symbols.slice(0, layout);

  return (
    <div className="app">
      <header className="topbar">
        <div className="logo">▲ Harsh Trade Studio</div>

        <div className="tf-bar" role="tablist" aria-label="Timeframe">
          {TIMEFRAMES.map((t) => (
            <button
              key={t.id}
              className={`btn ${t.id === tfId ? 'btn-on' : ''}`}
              onClick={() => setTfId(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <select
          className="select"
          value={chartType}
          onChange={(e) => setChartType(e.target.value as ChartType)}
          aria-label="Chart type"
        >
          {CHART_TYPES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>

        <details className="menu">
          <summary className="btn">Indicators</summary>

          <div className="menu-pop">
            <label>
              <input
                type="checkbox"
                checked={volume}
                onChange={(e) => setVolume(e.target.checked)}
              />
              Volume
            </label>

            {IND_LIST.map((i) => (
              <label key={i.id}>
                <input
                  type="checkbox"
                  checked={ind[i.id]}
                  onChange={(e) =>
                    setInd({
                      ...ind,
                      [i.id]: e.target.checked,
                    })
                  }
                />
                {i.label}
              </label>
            ))}
          </div>
        </details>

        <div className="group" aria-label="Zoom">
          <button className="btn" onClick={() => send('in')}>＋</button>
          <button className="btn" onClick={() => send('out')}>－</button>
          <button className="btn" onClick={() => send('reset')}>⟲</button>
          <button className="btn" onClick={() => send('latest')}>⇥</button>
        </div>

        <div className="group" aria-label="Layout">
          {([1, 2, 4] as const).map((n) => (
            <button
              key={n}
              className={`btn ${layout === n ? 'btn-on' : ''}`}
              onClick={() => setLayout(n)}
            >
              {n === 1 ? '▢' : n === 2 ? '◫' : '▦'}
            </button>
          ))}
        </div>

        <div className="group" aria-label="Theme">
          {(['light', 'dark', 'night'] as ThemeName[]).map((t) => (
            <button
              key={t}
              className={`btn ${theme === t ? 'btn-on' : ''}`}
              onClick={() => setTheme(t)}
            >
              {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>

        <button
          className="btn watch-toggle"
          onClick={() => setWatchOpen((o) => !o)}
        >
          ☰ Watchlist
        </button>
      </header>

      <div className="main">
        <nav className="tools" aria-label="Drawing tools">
          <button
            className={`tool ${tool === 'none' ? 'btn-on' : ''}`}
            onClick={() => setTool('none')}
            title="Cursor"
          >
            ➤
          </button>

          <button
            className={`tool ${tool === 'hline' ? 'btn-on' : ''}`}
            onClick={() => setTool('hline')}
            title="Horizontal line"
          >
            ━
          </button>

          <button
            className={`tool ${tool === 'trend' ? 'btn-on' : ''}`}
            onClick={() => setTool('trend')}
            title="Trend line"
          >
            ╱
          </button>

          <button
            className="tool"
            onClick={() => setClearSignal((n) => n + 1)}
            title="Delete drawings"
          >
            🗑
          </button>
        </nav>

        <div className={`grid grid-${layout}`}>
          {shown.map((id, i) => {
            const sym =
              SYMBOLS.find((s) => s.id === id) ?? SYMBOLS[0];

            return (
              <div
                key={i}
                className={`panel ${
                  layout > 1 && i === active ? 'panel-active' : ''
                }`}
                onPointerDown={() => setActive(i)}
              >
                <div className="panel-head">
                  <select
                    className="select"
                    value={sym.id}
                    onChange={(e) => setSymbolAt(i, e.target.value)}
                    aria-label="Symbol"
                  >
                    {SYMBOLS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.id} — {s.name}
                      </option>
                    ))}
                  </select>

                  {tool !== 'none' && (
                    <span className="hint">
                      {tool === 'hline'
                        ? 'Tap chart to add a line'
                        : 'Tap two points'}
                    </span>
                  )}
                </div>

                <div className="panel-body">
                  <Chart
                    symbol={sym}
                    tf={tf}
                    chartType={chartType}
                    theme={theme}
                    volume={volume}
                    ind={ind}
                    tool={tool}
                    clearSignal={clearSignal}
                    cmd={cmd}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <aside className={`watch ${watchOpen ? 'open' : ''}`}>
          <Watchlist
            activeId={shown[Math.min(active, shown.length - 1)]}
            onSelect={(id) => {
              setSymbolAt(Math.min(active, shown.length - 1), id);
              setWatchOpen(false);
            }}
          />
        </aside>
      </div>

      <footer className="statusbar">
        Free public Binance market data (no key needed). If unavailable,
        simulated prices are shown and labeled. Not financial advice.
      </footer>
    </div>
  );
}
