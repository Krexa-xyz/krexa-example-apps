import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { DISCLAIMER_FOOTER } from '../src/render.js';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  weight: ['400', '500', '600', '700', '800'],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  weight: ['400', '500', '600'],
});

export const metadata: Metadata = {
  title: 'Digest Lab — Test Any Trading Idea Safely',
  description:
    'Ask a market question, discover trading strategies, and see how they actually performed on past prices with $1,000 of pretend money.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body>
        <div className="shell">
          <header className="site-header">
            <a href="#top" className="brand">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v10M7 12h10" stroke="var(--orange)" />
              </svg>
              <span>Digest Lab</span>
            </a>

            <nav className="header-nav" aria-label="Primary">
              <a href="#how-it-works">How it works</a>
              <a href="#studio">Explore</a>
              <a href="#digests">Results</a>
            </nav>

            <span className="mode-label">Paper mode</span>
          </header>

          <main id="top">{children}</main>

          <footer className="site-footer">
            <span className="footer-brand">Digest Lab</span>
            <p className="footer-disclaimer">{DISCLAIMER_FOOTER}</p>
          </footer>
        </div>
      </body>
    </html>
  );
}
