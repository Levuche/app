import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { TipLayer } from '@/components/app-ui/tip-layer';
import { BuildbaseProvider } from '@/components/buildbase-provider';
import { NewRelicBrowser } from '@/components/new-relic-browser';
import { NotOnPrivatePages } from '@/components/not-on-private-pages';
import { ThemeProvider } from '@/components/theme-provider';
import { LevucheWebMcpTools } from '@/components/web-mcp-tools';
import { appUrl, site } from '@/lib/site';
import '@buildbase/sdk/css';
import './globals.css';

/*
 * The app's own fonts, served from the app (src/fonts/README.md): Inter for
 * everything people read or click (font-app), Sora for page and dialog
 * titles (font-app-display). Kit's font-sans is Sora too.
 */
const inter = localFont({
  src: '../fonts/Inter.woff2',
  variable: '--font-inter',
  weight: '100 900',
  display: 'swap',
});
const sora = localFont({
  src: '../fonts/Sora.woff2',
  variable: '--font-sora',
  weight: '100 800',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: { default: site.name, template: `%s | ${site.name}` },
  description: site.description,
  applicationName: site.name,
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-touch-icon.png',
  },
  // So the app can be added to a phone's home screen (#695). The file and
  // its icons are the brand's (Levuche/design brand/favicon), never redrawn.
  manifest: '/site.webmanifest',
  // A signed-in app: never in search results.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: site.themeColor,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${sora.variable}`}
      suppressHydrationWarning
    >
      <body className="bg-lv-canvas text-lv-text font-sans antialiased">
        <ThemeProvider
          attribute="data-lv"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <BuildbaseProvider>{children}</BuildbaseProvider>
          {/* Every tooltip in the app (components/app-ui/tooltip.tsx). */}
          <TipLayer />
        </ThemeProvider>
        {/* Not on the preview and share links: src/lib/private-paths.ts. */}
        <NotOnPrivatePages>
          <NewRelicBrowser />
          <LevucheWebMcpTools />
        </NotOnPrivatePages>
      </body>
    </html>
  );
}
