'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getBattleById } from '../../../src/history.js';
import type { BattleRecord } from '../../../src/judge.js';
import { ResultsView } from '../../components/ResultsView';

export default function HistoryDetailPage() {
  const params = useParams<{ id: string }>();
  const [record, setRecord] = useState<BattleRecord | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (params.id) {
      setRecord(getBattleById(params.id) ?? null);
    }
    setLoaded(true);
  }, [params.id]);

  if (!loaded) return <p>Loading scorecard…</p>;

  if (!record) {
    return (
      <div className="empty-bill">
        <p style={{ margin: '0 0 1rem' }}>That battle was not found in your browser history.</p>
        <Link href="/history" className="btn btn-outline">
          Back to History
        </Link>
      </div>
    );
  }

  return <ResultsView record={record} />;
}
