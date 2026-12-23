import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { ThemeProvider } from 'next-themes';
import { Toaster } from '@/components/ui/sonner';
import { OpenAgentsAuthProvider } from '@/lib/openagents-auth-context';
import { DialogsProvider } from '@/components/ui/dialogs-provider';
import { I18nProvider } from '@/lib/i18n';
import { MaintenanceBanner } from '@/components/maintenance/maintenance-banner';
import { DeploymentUpdate } from '@/components/update/deployment-update';
import { getServerTranslations, resolveLocale } from '@/lib/i18n/server';
import '@/styles/globals.css';

const inter = Inter({ subsets: ['latin'] });

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslations();
  return {
    title: t('metadata.title'),
    description: t('metadata.description'),
    ...staticMetadata,
  };
}

const staticMetadata: Metadata = {
  icons: {
    icon: [{ url: '/logo-mark.svg', type: 'image/svg+xml' }],
    apple: '/logo-mark.svg',
  },
  manifest: '/site.webmanifest',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Resolved per request from the persisted cookie, then `Accept-Language`,
  // then the edge geo header. Doing it here — rather than detecting in the
  // browser — means the first paint is already in the right language and SSR
  // and hydration agree on the markup.
  const { locale, hasStoredLocale } = await resolveLocale();

  return (
    <html lang={locale} suppressHydrationWarning>
      <head />
      {/* `suppressHydrationWarning` here is for the browser, not for us:
          extensions routinely stamp attributes onto <body> (cz-shortcut-listen,
          grammarly-*, …) before React hydrates, and each one raises a mismatch
          that buries real warnings. Scoped to this element — children still
          report normally. */}
      <body
        className={`${inter.className} bg-zinc-100 dark:bg-zinc-900`}
        suppressHydrationWarning
      >
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <I18nProvider initialLocale={locale} hasStoredLocale={hasStoredLocale}>
            <MaintenanceBanner />
            <DeploymentUpdate />
            {/* Legacy email/password AuthProvider was removed in v1.0 —
                Firebase (OpenAgentsAuthProvider) is the sole identity path. */}
            <OpenAgentsAuthProvider>
              <DialogsProvider>
                {children}
              </DialogsProvider>
            </OpenAgentsAuthProvider>
            <Toaster />
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
