import '../../strategyPet/app/pet.css';

export default function PetLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="pt-body">
      <div className="pt-shell">
        <header className="pt-header">
          <a href="/pet" className="pt-brand">
            Strategy Pet
          </a>
          <nav className="pt-nav" aria-label="Primary">
            <a href="/pet">Habitat</a>
            <a href="/pet/hatch">Hatch a Pet</a>
            <a href="/pet/diary">Diary</a>
            <a href="/pet/retire">Retire</a>
            <a href="/">All Examples</a>
          </nav>
        </header>

        <main className="pt-main">{children}</main>

        <footer className="pt-footer">
          <strong>Strategy Pet</strong>
          <span>
            Pretend money only. Backtests and paper trading don&apos;t guarantee future results. Not
            financial advice.
          </span>
        </footer>
      </div>
    </div>
  );
}
