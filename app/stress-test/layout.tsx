import '../../stressTestLab/app/globals.css';

export default function StressTestLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="shell">
      <header className="site-header">
        <a href="/stress-test" className="brand">
          <span className="brand-badge" aria-hidden="true">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#14141F"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 3h6M10 3v5l-4.5 9A2 2 0 0 0 7.3 20h9.4a2 2 0 0 0 1.8-3L14 8V3" />
              <path d="M8.5 14h7" />
            </svg>
          </span>
          <span className="brand-name">Stress Test Lab</span>
        </a>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <a
            href="/"
            style={{
              color: 'var(--ink)',
              textDecoration: 'none',
              fontWeight: 700,
              fontSize: '0.85rem',
            }}
          >
            All Examples
          </a>
          <span className="mode-pill">Paper mode · No real money</span>
        </div>
      </header>

      <main id="top">{children}</main>

      <footer className="site-footer">
        <strong>Stress Test Lab</strong>
        <p>Backtests use past prices and don&apos;t guarantee future results. Not financial advice.</p>
      </footer>
    </div>
  );
}
