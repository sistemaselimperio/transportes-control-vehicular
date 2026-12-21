import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { StaleDeploymentGuard } from "@/components/app/stale-deployment-guard";
import { SEASON_INIT_SCRIPT } from "@/lib/season";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const DESCRIPTION =
  "Plataforma interna de Comercializadora El Imperio para gestionar transporte, enturnamientos, caja, pagos y personal en un solo lugar.";

// The public origin, so the share image gets an absolute URL; the same variable the auth setup is built with.
const SITE_URL = process.env.BETTER_AUTH_URL;

export const metadata: Metadata = {
  metadataBase: SITE_URL ? new URL(SITE_URL) : undefined,
  applicationName: "Grupo Imperio",
  title: { default: "Grupo Imperio", template: "%s · Grupo Imperio" },
  description: DESCRIPTION,
  openGraph: { siteName: "Grupo Imperio", title: "Grupo Imperio", description: DESCRIPTION, locale: "es_CO", type: "website" },
  // An internal tool: nothing of it belongs in search engines.
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="es"
      data-scroll-behavior="smooth"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      // The theme and season scripts set data-theme / data-season on <html> before React hydrates.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: SEASON_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <StaleDeploymentGuard />
        {children}
      </body>
    </html>
  );
}
