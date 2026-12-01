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

export const metadata: Metadata = {
  title: "Control de Flota",
  description: "Control de vehículos de Transportes El Imperio y Fabián Páez",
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
