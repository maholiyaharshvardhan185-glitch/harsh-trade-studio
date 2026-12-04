
import { useEffect, useState } from 'react';
import { SYMBOLS, fmt } from '../core';

type Tick = {
  price: number;
  pct: number;
};

interface Props {
  activeId: string;
  onSelect: (id: string) => void;
}

export default function Watchlist({ activeId, onSelect }: Props) {
  const [ticks, setTicks] = useState<Record<string, Tick>>({});
  const [live, setLive] = useState(true);

  useEffect(() => {
    let alive = true;

    const load = async () => {
      try {
        const ids = JSON.stringify(SYMBOLS.map((s) => s.id));

        const response = await fetch(
          `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(ids)}`
        );

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const rows = (await response.json()) as {
          symbol: string;
          lastPrice: string;
          priceChangePercent: string;
        }[];

        if (!alive) return;

        const next: Record<string, Tick> = {};

        rows.forEach((item) => {
          next[item.symbol] = {
            price: Number(item.lastPrice),
            pct: Number(item.priceChangePercent),
          };
        });

        setTicks(next);
        setLive(true);
      } catch {
        if (alive) {
          setLive(false);
        }
      }
    };

    load();

    const intervalId = window.setInterval(load, 10000);

    return () => {
      alive = false;
      window.clearInterval(intervalId);
    };
  }, []);

  return (
    <div className="watch-inner">
      <div className="watch-title">
        Watchlist{' '}
        <span className={`badge ${live ? 'live' : 'simulated'}`}>
          {live ? 'LIVE' : 'OFFLINE'}
        </span>
      </div>

      {SYMBOLS.map((symbol) => {
        const tick = ticks[symbol.id];
        const direction = tick && tick.pct < 0 ? 'down' : 'up';

        return (
          <button
            key={symbol.id}
            className={`watch-row ${
              symbol.id === activeId ? 'active' : ''
            }`}
            onClick={() => onSelect(symbol.id)}
          >
            <span className="w-sym">
              <b>{symbol.id.replace('USDT', '')}</b>
              <small>{symbol.name}</small>
            </span>

            <span className="w-px">
              <b>
                {tick ? fmt(tick.price, symbol.dec) : '—'}
              </b>

              <small className={direction}>
                {tick
                  ? `${tick.pct >= 0 ? '+' : ''}${tick.pct.toFixed(2)}%`
                  : ''}
              </small>
            </span>
          </button>
        );
      })}
    </div>
  );
}
