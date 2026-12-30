'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fmtPct, loadCases, setActiveCaseId, type AutopsyCase } from '../../src/case';

export function ArchiveView() {
  const router = useRouter();
  const [cases, setCases] = useState<AutopsyCase[]>([]);

  useEffect(() => {
    setCases(loadCases());
  }, []);

  return (
    <>
      <section>
        <span className="au-type">Filing Cabinet · Local Archive</span>
        <h1 className="au-title">Case archive.</h1>
        <p className="au-lead">Reopen any previously investigated rule without spending API quota.</p>
      </section>

      {cases.length === 0 ? (
        <div className="au-folder">
          <p className="au-lead">No cases filed yet.</p>
          <a href="/autopsy" className="au-btn au-btn-red">
            Open your first case
          </a>
        </div>
      ) : (
        <div className="au-table-wrap">
          <table className="au-table">
            <thead>
              <tr>
                <th>Case</th>
                <th>Title</th>
                <th>Symbol</th>
                <th>Net %</th>
                <th>Trades</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {cases.map((c) => (
                <tr key={c.id}>
                  <td className="num">{c.caseNo}</td>
                  <td>{c.title}</td>
                  <td className="num">{c.symbol}</td>
                  <td className="num">
                    {c.baseline.refused ? 'Refused' : fmtPct(c.baseline.netPct)}
                  </td>
                  <td className="num">{c.baseline.trades ?? '—'}</td>
                  <td>
                    <button
                      type="button"
                      className="au-btn au-btn-ghost"
                      onClick={() => {
                        setActiveCaseId(c.id);
                        router.push('/autopsy/evidence');
                      }}
                    >
                      Open
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
