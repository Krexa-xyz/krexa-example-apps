import '../../lookalikeFinder/app/lookalike.css';

export default function LookalikeLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="lf-body">
      <div className="lf-shell">
        <header className="lf-header">
          <a href="/lookalike" className="lf-brand">
            Lookalike Finder
          </a>
          <nav className="lf-nav" aria-label="Primary">
            <a href="/lookalike">Catalogue</a>
            <a href="/lookalike/compare">Compare</a>
            <a href="/lookalike/add">Add Guess</a>
            <a href="/">All Examples</a>
          </nav>
        </header>

        <main className="lf-main">{children}</main>

        <footer className="lf-footer">
          <strong>Lookalike Finder</strong>
          <span>
            A match means similar numbers, never a trader&apos;s actual strategy. Backtests use past
            prices and don&apos;t guarantee future results. Not financial advice.
          </span>
        </footer>
      </div>
    </div>
  );
}
