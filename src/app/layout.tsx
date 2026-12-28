import type { Metadata } from "next";
import { Inter, League_Spartan } from "next/font/google";
import "./globals.css";
import { AuthSessionProvider } from "@/components/providers/auth-session-provider";
import { APP_NAME, APP_DESCRIPTION } from "@/config";
import { auth } from "@/lib/auth";
import { THEME_INIT_SCRIPT } from "@/components/layout/theme-toggle";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

/**
 * Headline face for marketing pages (see .display-headings). next/font downloads it at
 * build time and serves it from this site, so browsers never call Google and the
 * content security policy needs no font host.
 */
const leagueSpartan = League_Spartan({
  variable: "--font-league-spartan",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: `${APP_NAME} | Book Musicians, Filmmakers and Creatives`,
    template: `%s | ${APP_NAME}`,
  },
  description: APP_DESCRIPTION,
  keywords: ["hire creatives", "book musicians", "filmmakers", "DJs", "designers", "photographers", "venues", "creative marketplace"],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await auth();
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning className={`${inter.variable} ${leagueSpartan.variable} h-full antialiased`}>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} /></head>
      <body suppressHydrationWarning className="min-h-full flex flex-col font-sans">
        <AuthSessionProvider session={session}>{children}</AuthSessionProvider>
      </body>
    </html>
  );
}
