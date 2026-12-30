import '../../strategyBreedingLab/app/breeding.css';

export default function BreedingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bl-body">
      <div className="bl-shell">
        <header className="bl-header">
          <div className="bl-header-top">
            <a href="/breeding" className="bl-brand">
              <span className="bl-dna-dot" aria-hidden="true">
                <i className="bl-band-entry" />
                <i className="bl-band-exit" />
                <i className="bl-band-filter" />
                <i className="bl-band-risk" />
              </span>
              Strategy <span>Breeding Lab</span>
            </a>
            <span className="bl-badge bl-badge-neutral">Practice Only</span>
          </div>
          <nav className="bl-nav" aria-label="Primary">
            <a href="/breeding">Parent Picker</a>
            <a href="/breeding/mix">Gene Mixer</a>
            <a href="/breeding/results">Results</a>
            <a href="/breeding/tree">Family Tree</a>
            <a href="/breeding/exam">Final Exam</a>
            <a href="/">All Examples</a>
          </nav>
        </header>

        <main className="bl-main">{children}</main>

        <footer className="bl-footer">
          <strong>Strategy Breeding Lab</strong>
          <span>
            Practice only. Backtests use past prices and don&apos;t guarantee future results. Not
            financial advice.
          </span>
        </footer>
      </div>
    </div>
  );
}
