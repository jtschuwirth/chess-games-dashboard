import type { Metadata, Viewport } from "next";
import { Fira_Sans } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";

const fira = Fira_Sans({
  variable: "--font-fira",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

/*
  No `title` here on purpose. Every page is a client component behind an auth guard, so
  the title is a `<title>` each one renders and React hoists — and a metadata title would
  be a second one, with which of them the browser shows left to the order the document
  streamed in. The sign-in page renders its own.
*/
export const metadata: Metadata = {
  description: "Sync your chess.com and lichess games and track how your openings score",
};

export const viewport: Viewport = { themeColor: "#121411" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${fira.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
