import '../../strategyArena/app/arena.css';

export default function ArenaLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="ar-body">
      <div className="ar-shell">
        <header className="ar-masthead">
          <div className="ar-masthead-top">
            <a href="/arena" className="ar-brand">
              Strategy <span>Arena</span>
            </a>
            <span className="ar-edition-meta">Weekly Editorial Edition · Practice Only</span>
          </div>
          <nav className="ar-nav" aria-label="Primary">
            <a href="/arena">Current Issue</a>
            <a href="/arena/submit">Submit</a>
            <a href="/arena/vote">Blind Voting</a>
            <a href="/arena/results">Results</a>
            <a href="/arena/issues">Past Issues</a>
            <a href="/arena/admin">Admin</a>
            <a href="/">All Examples</a>
          </nav>
        </header>

        <main className="ar-main">{children}</main>

        <footer className="ar-footer">
          <strong>Strategy Arena</strong>
          <span>
            Practice only. Backtests use past prices and don&apos;t guarantee future results. Not
            financial advice.
          </span>
        </footer>
      </div>
    </div>
  );
}
