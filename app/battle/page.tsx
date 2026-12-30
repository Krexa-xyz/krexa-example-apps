'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { loadHistory } from '../../strategyBattle/src/history.js';
import type { BattleRecord } from '../../strategyBattle/src/judge.js';

export default function BattleHomePage() {
  const [recent, setRecent] = useState<BattleRecord[]>([]);

  useEffect(() => {
    setRecent(loadHistory().slice(0, 5));
  }, []);

  return (
    <>
      <section>
        <h1 className="poster-title" style={{ marginBottom: '1rem' }}>
          Two Rules Enter. One Leaves.
        </h1>

        <div className="arena" aria-label="Head-to-head arena">
          <div className="corner corner-red">
            <span className="corner-tag">Red Corner</span>
            <h2 className="corner-name">Player 1</h2>
            <p className="corner-rule">
              Write a trading rule in plain English. Your rule stays hidden until your opponent
              submits theirs.
            </p>
          </div>
          <div className="vs-badge" aria-hidden="true">
            VS
          </div>
          <div className="corner corner-blue">
            <span className="corner-tag">Blue Corner</span>
            <h2 className="corner-name">Player 2</h2>
            <p className="corner-rule">
              Join by invite link or enter both sides locally. Same coin, same dates, same pretend
              cash.
            </p>
          </div>
        </div>

        <div className="arena-meta">
          <span>Same Coin</span>
          <span>Same Dates</span>
          <span>Same Pretend Cash</span>
        </div>
      </section>

      <div className="action-row">
        <Link href="/battle/setup" className="btn btn-red">
          Set Up a Battle
        </Link>
        <Link href="/battle/invite" className="btn btn-blue">
          Invite a Friend (Blind Duel)
        </Link>
        <Link href="/battle/history" className="btn btn-outline">
          View History
        </Link>
      </div>

      <section>
        <h2 className="section-heading">Recent Fight Card</h2>
        {recent.length > 0 ? (
          <div className="bout-list">
            {recent.map((b) => (
              <Link key={b.id} href={`/battle/history/${b.id}`} className="bout-row">
                <div>
                  <div className="bout-matchup">
                    {b.red.name} vs {b.blue.name}
                  </div>
                  <div className="bout-meta">
                    {b.symbol} · ${b.capital.toLocaleString()} ·{' '}
                    {new Date(b.createdAt).toLocaleDateString()}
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
            No battles fought yet. Start your first real head-to-head matchup above.
          </div>
        )}
      </section>
    </>
  );
}
