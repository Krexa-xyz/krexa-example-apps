'use client';

import { useEffect, useState } from 'react';
import {
  formatPct,
  loadAllSpecies,
  loadTestRecords,
  type StyleTestRecord,
  type TradingSpecies,
} from '../../src/species';

export function CatalogueView() {
  const [speciesList, setSpeciesList] = useState<TradingSpecies[]>([]);
  const [records, setRecords] = useState<Record<string, StyleTestRecord>>({});

  useEffect(() => {
    setSpeciesList(loadAllSpecies());
    setRecords(loadTestRecords());
  }, []);

  const testedCount = speciesList.filter((s) => records[s.slug] && !records[s.slug]!.refused).length;

  return (
    <>
      <section className="lf-intro">
        <span className="lf-sc">Field Guide · Style Catalogue</span>
        <h1 className="lf-title">Cataloguing trading styles by how their numbers behave.</h1>
        <p className="lf-lead">
          Each entry below is a well-known trading style treated like a specimen: its plain-English
          rule, its habits, and its real historical test record. These are public style profiles —
          never anyone&apos;s private rules.
        </p>
        <p className="lf-note-strip">
          A resemblance means similar numbers on past prices — never a trader&apos;s actual
          strategy. We never try to identify traders or reconstruct their private rules.
        </p>
      </section>

      <div className="lf-actions">
        <a href="/lookalike/compare" className="lf-btn">
          Compare with leaderboard ({testedCount} tested)
        </a>
        <a href="/lookalike/add" className="lf-btn lf-btn-ghost">
          Add your own guess
        </a>
      </div>

      <section aria-label="Style catalogue index">
        <div className="lf-index">
          {speciesList.map((s) => {
            const rec = records[s.slug];
            const isEdited = Boolean(s.defaultRule && s.rule.trim() !== s.defaultRule.trim());
            const isLowSample =
              rec && !rec.refused && typeof rec.trades === 'number' && rec.trades < 5;

            return (
              <a key={s.slug} href={`/lookalike/${s.slug}`} className="lf-index-row">
                <div>
                  <div className="lf-index-head">
                    <span className="lf-plate-no">{s.plateNo}</span>
                    <h2 className="lf-species-name">{s.name}</h2>
                    <span className="lf-species-latin">{s.habitat}</span>
                    {s.isCustom ? <span className="lf-stamp lf-stamp-ochre">Your guess</span> : null}
                    {isEdited ? <span className="lf-stamp lf-stamp-neutral">Edited</span> : null}
                  </div>
                  <p className="lf-index-summary">{s.summary}</p>
                </div>

                <div className="lf-index-meta">
                  {rec ? (
                    rec.refused ? (
                      <span className="lf-stamp lf-stamp-ochre">Rule incomplete</span>
                    ) : (
                      <>
                        <span>{formatPct(rec.netPct, 1)}</span>
                        <span>
                          {rec.trades ?? 0} trade{rec.trades === 1 ? '' : 's'}
                          {isLowSample ? ' (low)' : ''}
                        </span>
                        <span className="lf-stamp lf-stamp-sage">Tested</span>
                      </>
                    )
                  ) : (
                    <span className="lf-stamp lf-stamp-neutral">Untested</span>
                  )}
                </div>
              </a>
            );
          })}
        </div>
      </section>
    </>
  );
}
