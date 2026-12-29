import type { Metadata } from 'next';
import { Anton, Inter, JetBrains_Mono } from 'next/font/google';
import Link from 'next/link';
import { ThemeToggle } from './components/ThemeToggle';
import './globals.css';

const anton = Anton({
  subsets: ['latin'],
  variable: '--font-display',
  weight: '400',
});

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  weight: ['400', '500', '600', '700', '800'],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  weight: ['500', '600', '700'],
});

export const metadata: Metadata = {
  title: 'Strategy Battle — Championship Trading Rule Arena',
  description:
    'Put two plain-English trading rules in the ring on the same coin, dates, and pretend capital. Practice only — not financial advice.',
};

const themeInitScript = `
(function(){
  try {
    var saved = localStorage.getItem('sb_theme');
    var theme = saved || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
  } catch(e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${anton.variable} ${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <div className="poster-shell">
          <header className="site-header">
            <Link href="/" className="brand">
              <span className="brand-corners" aria-hidden="true">
                <span className="dot-red" />
                <span className="dot-blue" />
              </span>
              <span className="brand-text">STRATEGY BATTLE</span>
            </Link>

            <nav className="site-nav" aria-label="Main">
              <Link href="/setup">Set Up</Link>
              <Link href="/invite">Invite</Link>
              <Link href="/history">History</Link>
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
      </body>
    </html>
  );
}
