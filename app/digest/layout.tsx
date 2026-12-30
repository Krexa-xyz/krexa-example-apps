import { DISCLAIMER_FOOTER } from '../../researchDigest/src/render.js';
import '../../researchDigest/app/globals.css';

export default function DigestLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="shell">
      <header className="site-header">
        <a href="/digest" className="brand">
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
          <a href="/">All Examples</a>
        </nav>

        <span className="mode-label">Paper mode</span>
      </header>

      <main id="top">{children}</main>

      <footer className="site-footer">
        <span className="footer-brand">Digest Lab</span>
        <p className="footer-disclaimer">{DISCLAIMER_FOOTER}</p>
      </footer>
    </div>
  );
}
