import Link from 'next/link';
import { ThemeToggle } from '../../strategyBattle/app/components/ThemeToggle';
import '../../strategyBattle/app/globals.css';

const themeInitScript = `
(function(){
  try {
    var saved = localStorage.getItem('sb_theme');
    var theme = saved || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
  } catch(e) {}
})();
`;

export default function BattleLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      <div className="poster-shell">
        <header className="site-header">
          <Link href="/battle" className="brand">
            <span className="brand-corners" aria-hidden="true">
              <span className="dot-red" />
              <span className="dot-blue" />
            </span>
            <span className="brand-text">STRATEGY BATTLE</span>
          </Link>

          <nav className="site-nav" aria-label="Main">
            <Link href="/battle/setup">Set Up</Link>
            <Link href="/battle/invite">Invite</Link>
            <Link href="/battle/history">History</Link>
            <a href="/">All Examples</a>
          </nav>

          <ThemeToggle />
        </header>

        <main className="main-content">{children}</main>

        <footer className="site-footer">
          <strong>STRATEGY BATTLE</strong>
          <p>
            Practice with pretend money only. Backtests use past prices and don&apos;t guarantee
            future results. Not financial advice.
          </p>
        </footer>
      </div>
    </>
  );
}
