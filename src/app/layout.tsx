import type { Metadata } from 'next';
import { JetBrains_Mono, Lora, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const lora = Lora({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  style: 'italic',
  variable: '--font-lora',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-jetbrains',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'TripSplit — Collaborative Multi-Stop Trip Planner & Expense Settlement',
  description:
    'Plan multi-stop routes with custom travel modes, collaborate with late joiners & early leavers, track shared expenses, and settle with minimal transfers.',
  icons: {
    icon: '/tripsplit-logo.jpg',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`h-full antialiased ${lora.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-full bg-[#DAF2F8] text-[#161E46] font-sans italic selection:bg-[#D2F0F7] selection:text-[#161E46]">
        {children}
      </body>
    </html>
  );
}
