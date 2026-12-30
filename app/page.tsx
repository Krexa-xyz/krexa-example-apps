import './hub.css';

const EXAMPLES = [
  {
    href: '/digest',
    name: 'Digest Lab',
    description:
      'Enter any market topic. Runs deep research, extracts testable trading rules, and backtests every idea with $1,000 of pretend capital.',
    points: ['Deep research & rule extraction', 'HTML, Markdown & JSON reports', 'Refusal reasons recorded cleanly'],
    cta: 'Open Digest Lab →',
  },
  {
    href: '/stress-test',
    name: 'Stress Test Lab',
    description:
      'Turns one plain-English strategy into up to 15 deterministic variations across thresholds, assets, timeframes, and date windows.',
    points: ['Live streaming progress bar', 'Zero-centered return bar chart', 'Holds up / Mixed / Fragile score'],
    cta: 'Open Stress Test Lab →',
  },
  {
    href: '/battle',
    name: 'Strategy Battle',
    description:
      'Two plain-English trading rules compete head-to-head on the same coin, dates, and pretend capital in a championship arena.',
    points: ['Blind-duel friend invite links', 'Tinker Lab with cached reruns', 'Optional paper-money rematch'],
    cta: 'Open Strategy Battle →',
  },
  {
    href: '/tutor',
    name: 'Strategy Tutor',
    description:
      'Chat patiently through a trading idea until it is clear enough to test on past prices with $1,000 of pretend money.',
    points: ['Guided SSE chat coach', 'Live readiness checklist', 'One-click historical test'],
    cta: 'Open Strategy Tutor →',
  },
  {
    href: '/lookalike',
    name: 'Lookalike Finder',
    description:
      'A naturalist’s field guide that backtests trading styles and compares their numbers against real public leaderboard entries.',
    points: ['Numbered specimen plates', 'Honest similarity guardrails', 'Add your own field guess'],
    cta: 'Open Lookalike Finder →',
  },
  {
    href: '/arena',
    name: 'Strategy Arena',
    description:
      'A weekly editorial contest where plain-English rules run under identical settings, readers vote blindly, and winners run on paper.',
    points: ['Blind voting & tie handling', 'People’s Choice & Best Performer', 'Paper trading (max 5 agents)'],
    cta: 'Open Strategy Arena →',
  },
  {
    href: '/pet',
    name: 'Strategy Pet',
    description:
      'A storybook terrarium where your plain-English trading rule becomes a hand-drawn creature whose mood follows its real paper-agent P&L.',
    points: ['Real mood thresholds & resting state', 'Diary of real checks & trades', '5-pet cap with waiting list'],
    cta: 'Open Strategy Pet →',
  },
  {
    href: '/you-vs-krexa',
    name: 'You vs Krexa',
    description:
      'A 9:16 dark arcade game where you race a 10-second clock to call Buy, Hold, or Sell before the hidden future move is revealed.',
    points: ['Seeded hidden-future rounds', 'Countdown ring, streak & SFX', 'Full Krexa backtest on final screen'],
    cta: 'Play You vs Krexa →',
  },
  {
    href: '/autopsy',
    name: 'Strategy Autopsy',
    description:
      'A detective’s case file that investigates why a trading rule struggled using real risk flags, cost drag, drawdowns, and retests.',
    points: ['Real Krexa exhibits & monthly P&L', 'Cross-symbol & window experiments', 'Evidence, not certainty'],
    cta: 'Open Strategy Autopsy →',
  },
  {
    href: '/breeding',
    name: 'Strategy Breeding Lab',
    description:
      'A bright genetics lab where you combine two plain-English trading rules into a child rule, test it on past prices, and grow a family tree.',
    points: ['DNA-banded gene mixer (entry, exit, filter, risk)', 'Zoomable petri-dish family tree', 'Held-back 2026 final exam'],
    cta: 'Open Breeding Lab →',
  },
];

const EXTERNAL_LINKS = [
  { href: 'https://krexa.xyz', label: 'Krexa' },
  { href: 'https://krexa.xyz/developers', label: 'Developer API' },
  { href: 'https://krexa.xyz/docs/partner/endpoints', label: 'API Docs' },
];

export default function HubPage() {
  return (
    <div className="hub-body">
      <div className="hub-shell">
        <header className="hub-header">
          <span className="hub-brand">Krexa Examples</span>

          <nav className="hub-header-right" aria-label="Krexa resources">
            <div className="hub-ext-links">
              {EXTERNAL_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hub-ext-link"
                >
                  {link.label} ↗
                </a>
              ))}
            </div>
            <span className="hub-pill">Test keys only · Paper mode</span>
          </nav>
        </header>

        <main className="hub-main">
          <section className="hub-intro">
            <h1 className="hub-title">
              Ten example apps on <span>one site.</span>
            </h1>
            <p className="hub-lead">
              Preview each frontpage, see what it does, and jump straight in. Every app uses pretend
              capital and test keys only — no live trading.
            </p>
          </section>

          <section className="hub-grid-3" aria-label="Krexa example apps">
            {EXAMPLES.map((app) => (
              <article key={app.href} className="hub-card">
                <a
                  href={app.href}
                  className="hub-preview-cell"
                  aria-label={`Preview of ${app.name}`}
                >
                  <div className="hub-preview-frame-wrap">
                    <iframe
                      src={app.href}
                      title={`${app.name} frontpage preview`}
                      className="hub-preview-iframe"
                      loading="lazy"
                      tabIndex={-1}
                      aria-hidden="true"
                    />
                  </div>
                  <span className="hub-preview-label">{app.name} · Frontpage</span>
                </a>

                <div className="hub-info-cell">
                  <h2>{app.name}</h2>
                  <p>{app.description}</p>
                  <ul className="hub-bullets">
                    {app.points.map((pt) => (
                      <li key={pt}>{pt}</li>
                    ))}
                  </ul>
                </div>

                <a href={app.href} className="hub-link-cell">
                  <span className="hub-link-path">{app.href}</span>
                  <span className="hub-link-cta">{app.cta}</span>
                </a>
              </article>
            ))}
          </section>
        </main>

        <footer className="hub-footer">
          <div className="hub-footer-left">
            <strong>Krexa Examples</strong>
            <div className="hub-ext-links">
              {EXTERNAL_LINKS.map((link) => (
                <a
                  key={`footer-${link.href}`}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hub-ext-link"
                >
                  {link.label} ↗
                </a>
              ))}
            </div>
          </div>
          <p>
            Backtests use past prices and don&apos;t guarantee future results. Not financial advice.
          </p>
        </footer>
      </div>
    </div>
  );
}
