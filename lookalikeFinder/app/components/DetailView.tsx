'use client';

import { useEffect, useState } from 'react';
import {
  clearRuleOverride,
  getOrCreateEndUserId,
  loadAllSpecies,
  loadDecodeCache,
  loadTestRecords,
  saveDecodeCache,
  saveRuleOverride,
  saveTestRecord,
  type StyleTestRecord,
  type TradingSpecies,
} from '../../src/species';
import { SpecimenPlate } from './SpecimenPlate';

export function DetailView({ slug }: { slug: string }) {
  const [species, setSpecies] = useState<TradingSpecies | null>(null);
  const [editableRule, setEditableRule] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [record, setRecord] = useState<StyleTestRecord | undefined>(undefined);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const all = loadAllSpecies();
    const found = all.find((s) => s.slug === slug) ?? null;
    setSpecies(found);
    if (found) {
      setEditableRule(found.rule);
      const recs = loadTestRecords();
      setRecord(recs[found.slug]);
    }
    setLoaded(true);
  }, [slug]);

  function handleResetRule() {
    if (!species?.defaultRule) return;
    clearRuleOverride(species.slug);
    setEditableRule(species.defaultRule);
    setSpecies({ ...species, rule: species.defaultRule });
  }

  async function runTest() {
    if (!species || testing) return;
    const ruleText = editableRule.trim();
    if (!ruleText) return;

    setError(null);
    setTesting(true);
    try {
      const decodeCache = loadDecodeCache();
      const cachedDec = decodeCache[ruleText];

      const res = await fetch('/api/lookalike/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rule: ruleText,
          symbol: species.habitat,
          capital: 1000,
          endUserId: getOrCreateEndUserId(),
          ...(cachedDec ? { decodeId: cachedDec.decodeId, confidence: cachedDec.confidence } : {}),
        }),
      });
      const data = (await res.json()) as StyleTestRecord & { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Could not run the historical test right now.');
        return;
      }

      if (data.decodeId) {
        saveDecodeCache(ruleText, data.decodeId, data.confidence);
      }
      if (species.defaultRule && ruleText !== species.defaultRule.trim()) {
        saveRuleOverride(species.slug, ruleText);
      } else if (ruleText !== species.rule.trim()) {
        saveRuleOverride(species.slug, ruleText);
      }
      setSpecies({ ...species, rule: ruleText });
      saveTestRecord(species.slug, data);
      setRecord(data);
    } catch {
      setError('Lost connection while testing this style. Please try again.');
    } finally {
      setTesting(false);
    }
  }

  return (
    <>
      <a href="/lookalike" className="lf-back">
        ← Back to style catalogue
      </a>

      {!loaded ? (
        <p className="lf-field-hint">Loading specimen plate…</p>
      ) : !species ? (
        <div className="lf-error" role="alert">
          No specimen plate found for &ldquo;{slug}&rdquo;. Return to the{' '}
          <a href="/lookalike">style catalogue</a> to pick a species or add your own guess.
        </div>
      ) : (
        <SpecimenPlate
          species={species}
          record={record}
          testing={testing}
          error={error}
          onRunTest={runTest}
          showCompareLink
          editableRule={editableRule}
          onRuleChange={setEditableRule}
          onResetRule={species.defaultRule ? handleResetRule : undefined}
        />
      )}
    </>
  );
}
