import type { Metadata } from 'next';
import { Bricolage_Grotesque, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-display',
  weight: ['500', '600', '700', '800'],
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  weight: ['400', '500', '600', '700'],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  weight: ['500', '600', '700'],
});

export const metadata: Metadata = {
  title: 'Stress Test Lab — Paper-Test Any Strategy',
  description:
    'Enter a trading idea, test deterministic variations on historical prices with pretend money, and inspect the robustness report.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body>
        <div className="shell">
          <header className="site-header">
            <a href="#top" className="brand">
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
            <span className="mode-pill">Paper mode · No real money</span>
          </header>

          <main id="top">{children}</main>

          <footer className="site-footer">
            <strong>Stress Test Lab</strong>
            <p>Backtests use past prices and don&apos;t guarantee future results. Not financial advice.</p>
          </footer>
        </div>
      </body>
    </html>
  );
}
