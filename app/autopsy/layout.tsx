import '../../strategyAutopsy/app/autopsy.css';

export default function AutopsyLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="au-body">
      <div className="au-shell">
        <header className="au-header">
          <div className="au-header-top">
            <a href="/autopsy" className="au-brand">
              Strategy <span>Autopsy</span>
            </a>
            <span className="au-type">Case File · Evidence, Not Certainty</span>
          </div>
          <nav className="au-nav" aria-label="Primary">
            <a href="/autopsy">Open Case</a>
            <a href="/autopsy/evidence">Evidence</a>
            <a href="/autopsy/experiments">Experiments</a>
            <a href="/autopsy/verdict">Verdict</a>
            <a href="/autopsy/archive">Archive</a>
            <a href="/">All Examples</a>
          </nav>
        </header>

        <main className="au-main">{children}</main>

        <footer className="au-footer">
          <strong>Strategy Autopsy</strong>
          <span>
            Evidence, not certainty. Backtests use past prices and don&apos;t guarantee future
            results. Not financial advice.
          </span>
        </footer>
      </div>
    </div>
  );
}
