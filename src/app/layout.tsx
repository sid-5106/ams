import type {Metadata} from 'next';
import {JetBrains_Mono, Sora} from 'next/font/google';
import './globals.css';

const sora = Sora({
  subsets: ['latin'],
  variable: '--font-body',
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'AMS OpsFlow — Live Workflow',
  description: 'Interactive Workflow Guide for AMS Account Operations',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="light" suppressHydrationWarning>
      <body className={`${sora.variable} ${jetBrainsMono.variable} font-body antialiased bg-background text-foreground`}>
        {children}
      </body>
    </html>
  );
}
