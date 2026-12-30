'use client';

import type { EquityPoint, StyleTestRecord, TradingSpecies } from '../../src/species';
import { formatPct } from '../../src/species';

function CurvePlate({ curve, from, to }: { curve: EquityPoint[]; from?: string | null; to?: string | null }) {
  if (curve.length < 2) return null;
  const w = 640;
  const h = 140;
  const padX = 10;
  const padY = 14;
  const values = curve.map((p) => p.equity);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;

  const points = curve
    .map((pt, i) => {
      const x = padX + (i / (curve.length - 1)) * (w - padX * 2);
      const y = h - padY - ((pt.equity - min) / span) * (h - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const firstEq = curve[0]!.equity;
  const baselineY = h - padY - ((firstEq - min) / span) * (h - padY * 2);

  return (
    <div className="lf-curve-wrap">
      <svg
        className="lf-curve-svg"
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Past-price equity curve from ${from ?? curve[0]!.day} to ${to ?? curve[curve.length - 1]!.day}`}
        preserveAspectRatio="none"
      >
        <line
          x1={padX}
          y1={baselineY}
          x2={w - padX}
          y2={baselineY}
          className="lf-curve-baseline"
        />
        <polyline className="lf-curve-line" points={points} />
      </svg>
      <p className="lf-curve-caption">
        Real backtest curve · {from ?? curve[0]!.day} → {to ?? curve[curve.length - 1]!.day} ·
        Range ${Math.round(min).toLocaleString()}–${Math.round(max).toLocaleString()}
      </p>
    </div>
  );
}

export function SpecimenPlate({
  species,
  record,
  testing,
  error,
  onRunTest,
  showCompareLink,
  editableRule,
  onRuleChange,
  onResetRule,
}: {
  species: TradingSpecies;
  record?: StyleTestRecord;
  testing: boolean;
  error: string | null;
  onRunTest: () => void;
  showCompareLink?: boolean;
  editableRule?: string;
  onRuleChange?: (next: string) => void;
  onResetRule?: () => void;
}) {
  const isModified =
    Boolean(species.defaultRule && editableRule && editableRule.trim() !== species.defaultRule.trim());

  return (
    <article className="lf-plate" aria-label={`${species.plateNo} ${species.name}`}>
      <div className="lf-plate-top">
        <div>
          <span className="lf-plate-no">
            Plate {species.plateNo} · Habitat: {species.habitat} · {species.cadence}
          </span>
          <h1 className="lf-plate-title">{species.name}</h1>
          <span className="lf-species-latin">{species.latinSubtitle}</span>
        </div>
        {record ? (
          record.refused ? (
            <span className="lf-stamp lf-stamp-ochre">Rule incomplete</span>
          ) : (
            <span className="lf-stamp lf-stamp-sage">Tested</span>
          )
        ) : (
          <span className="lf-stamp lf-stamp-neutral">Untested</span>
        )}
      </div>

      <p className="lf-lead">{species.summary}</p>

      <div className="lf-plate-section">
        <span className="lf-sc">Field rule (plain English — editable)</span>
        {onRuleChange ? (
          <>
            <textarea
              className="lf-textarea"
              aria-label={`Edit rule for ${species.name}`}
              value={editableRule ?? species.rule}
              onChange={(e) => onRuleChange(e.target.value)}
              disabled={testing}
            />
            {isModified && onResetRule ? (
              <div className="lf-actions">
                <span className="lf-field-hint">
                  Rule edited — testing will decode once and cache.
                </span>
                <button
                  type="button"
                  className="lf-btn lf-btn-ghost"
                  onClick={onResetRule}
                  disabled={testing}
                >
                  Reset to default
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <p className="lf-rule-quote">{species.rule}</p>
        )}
      </div>

      <div className="lf-plate-section">
        <span className="lf-sc">Observed habits</span>
        <dl className="lf-habits-list">
          <div>
            <dt>Trade pace</dt>
            <dd>{species.habits.pace}</dd>
          </div>
          <div>
            <dt>Favored weather</dt>
            <dd>{species.habits.favoredWeather}</dd>
          </div>
          <div>
            <dt>Known blind spot</dt>
            <dd>{species.habits.blindSpot}</dd>
          </div>
        </dl>
      </div>

      <div className="lf-plate-section">
        <span className="lf-sc">Historical test record ($1,000 pretend money)</span>

        {error ? (
          <div className="lf-error" role="alert">
            {error}
          </div>
        ) : null}

        {!record ? (
          <p className="lf-field-hint">
            Not tested yet. Run a real backtest on demand to populate this plate (results are cached
            locally and on the server).
          </p>
        ) : record.refused ? (
          <div className="lf-note-strip" role="status">
            <strong>Could not test this rule:</strong> {record.reason}
          </div>
        ) : (
          <>
            <div className="lf-ledger">
              <div className="lf-metric">
                <span>Net return</span>
                <strong>{formatPct(record.netPct, 1)}</strong>
              </div>
              <div className="lf-metric">
                <span>Trades</span>
                <strong>{record.trades ?? '—'}</strong>
              </div>
              <div className="lf-metric">
                <span>Max drawdown</span>
                <strong>{formatPct(record.maxDrawdownPct, 1)}</strong>
              </div>
              <div className="lf-metric">
                <span>Cost drag</span>
                <strong>{formatPct(record.costDragPct, 1)}</strong>
              </div>
            </div>

            {record.curve.length >= 2 ? (
              <CurvePlate curve={record.curve} from={record.from} to={record.to} />
            ) : null}

            {typeof record.trades === 'number' && record.trades < 5 ? (
              <p className="lf-note-strip">
                Low sample warning: only {record.trades} trade{record.trades === 1 ? '' : 's'}{' '}
                occurred in this test, so luck could explain the outcome.
              </p>
            ) : null}

            <p className="lf-field-hint">
              {record.cachedBacktest ? 'Loaded from cache. ' : ''}
              {record.reusedDecode ? 'Reused decoded rule. ' : ''}
              This is a public style profile — never a trader&apos;s private rules. Past results
              never predict future returns.
            </p>
          </>
        )}

        <div className="lf-actions lf-actions-spaced">
          <button
            type="button"
            className="lf-btn"
            onClick={onRunTest}
            disabled={testing || (onRuleChange !== undefined && !(editableRule ?? species.rule).trim())}
          >
            {testing
              ? 'Testing on past prices…'
              : isModified
                ? 'Save rule & run test'
                : record
                  ? 'Re-run test record'
                  : 'Run historical test ($1,000 paper)'}
          </button>
          {showCompareLink ? (
            <a href="/lookalike/compare" className="lf-btn lf-btn-ghost">
              Compare with leaderboard
            </a>
          ) : null}
        </div>
      </div>
    </article>
  );
}
