import { useEffect, useState } from 'react';
import { SYMBOLS, fmt } from '../lib/core';

type Tick = { price: number; pct: number };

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
        const r = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(ids)}`);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const rows = (await r.json()) as { symbol: string; lastPrice: string; priceChangePercent: string }[];
        if (!alive) return;
        const next: Record<string, Tick> = {};
        rows.forEach((x) => { next[x.symbol] = { price: +x.lastPrice, pct: +x.priceChangePercent }; });
        setTicks(next);
        setLive(true);
      } catch {
        if (alive) setLive(false);
      }
    };
    load();
    const id = setInterval(load, 10000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  return (
    <div className="watch-inner">
      <div className="watch-title">
        Watchlist <span className={`badge ${live ? 'live' : 'simulated'}`}>{live ? 'LIVE' : 'OFFLINE'}</span>
      </div>
      {SYMBOLS.map((s) => {
        const t = ticks[s.id];
        const dir = t && t.pct < 0 ? 'down' : 'up';
        return (
          <button key={s.id} className={`watch-row ${s.id === activeId ? 'active' : ''}`} onClick={() => onSelect(s.id)}>
            <span className="w-sym"><b>{s.id.replace('USDT', '')}</b><small>{s.name}</small></span>
            <span className="w-px">
              <b>{t ? fmt(t.price, s.dec) : '—'}</b>
              <small className={dir}>{t ? `${t.pct >= 0 ? '+' : ''}${t.pct.toFixed(2)}%` : ''}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}
