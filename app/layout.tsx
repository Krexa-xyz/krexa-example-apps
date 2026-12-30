import type { Metadata } from 'next';
import {
  Anton,
  Bricolage_Grotesque,
  Inter,
  JetBrains_Mono,
  Newsreader,
  Plus_Jakarta_Sans,
} from 'next/font/google';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans', weight: ['400', '500', '600', '700', '800'] });
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', weight: ['400', '500', '600', '700'] });
const newsreader = Newsreader({ subsets: ['latin'], variable: '--font-serif', weight: ['400', '500', '600'], style: ['normal', 'italic'] });
const anton = Anton({ subsets: ['latin'], variable: '--font-anton', weight: '400' });
const bricolage = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', weight: ['500', '600', '700', '800'] });
const plusJakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta', weight: ['400', '500', '600', '700'] });

export const metadata: Metadata = {
  title: 'Krexa Examples — 10 Apps Powered by the Krexa Partner API',
  description:
    'Digest Lab, Stress Test Lab, Strategy Battle, Strategy Tutor, Lookalike Finder, Strategy Arena, Strategy Pet, You vs Krexa, Strategy Autopsy, and Strategy Breeding Lab — 10 example web apps powered by the Krexa Partner API using test keys only and pretend capital.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} ${newsreader.variable} ${anton.variable} ${bricolage.variable} ${plusJakarta.variable}`}
      suppressHydrationWarning
    >
      <body style={{ margin: 0, padding: 0 }}>{children}</body>
    </html>
  );
}
