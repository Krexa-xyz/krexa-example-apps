'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { clearHistory, loadHistory } from '../../src/history.js';
import type { BattleRecord } from '../../src/judge.js';

export default function HistoryPage() {
  const [items, setItems] = useState<BattleRecord[]>([]);

  useEffect(() => {
    setItems(loadHistory());
  }, []);

  function handleClear() {
    clearHistory();
    setItems([]);
  }

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: '1rem' }}>
        <h1 className="poster-title">Battle History</h1>
        {items.length > 0 ? (
          <button type="button" className="btn btn-outline" onClick={handleClear}>
            Clear History
          </button>
        ) : null}
      </div>

      {items.length > 0 ? (
        <div className="bout-list">
          {items.map((b) => (
            <Link key={b.id} href={`/history/${b.id}`} className="bout-row">
              <div>
                <div className="bout-matchup">
                  {b.red.name} vs {b.blue.name}
                </div>
                <div className="bout-meta">
                  {b.symbol} · ${b.capital.toLocaleString()} ·{' '}
                  {new Date(b.createdAt).toLocaleString()}
                </div>
              </div>
              <span
                className={`round-winner-tag ${
                  b.judgement.winner === 'red'
                    ? 'tag-red'
                    : b.judgement.winner === 'blue'
                      ? 'tag-blue'
                      : 'tag-draw'
                }`}
              >
                {b.judgement.headline}
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="empty-bill">
          <p style={{ margin: '0 0 1rem' }}>No battles saved in this browser yet.</p>
          <Link href="/setup" className="btn btn-red">
            Set Up a Battle
          </Link>
        </div>
      )}
    </>
  );
}
