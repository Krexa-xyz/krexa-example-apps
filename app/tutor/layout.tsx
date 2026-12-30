import '../../strategyTutor/app/tutor.css';

export default function TutorLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="tutor-body">
      <div className="tutor-shell">
        <header className="tutor-header">
          <a href="/tutor" className="tutor-brand">
            Strategy Tutor
          </a>
          <nav className="tutor-nav" aria-label="Primary">
            <a href="/">All Examples</a>
            <span className="tutor-pill">Practice only · No real money</span>
          </nav>
        </header>

        <main className="tutor-main">{children}</main>

        <footer className="tutor-footer">
          <strong>Strategy Tutor</strong>
          <span>
            Backtests use past prices and don&apos;t guarantee future results. Not financial advice.
          </span>
        </footer>
      </div>
    </div>
  );
}
