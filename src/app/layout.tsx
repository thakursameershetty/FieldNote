import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter, Noto_Sans_Devanagari, Noto_Sans_Telugu } from "next/font/google";
import { Backdrop } from "@/components/glass";
import { Providers } from "@/components/Providers";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const telugu = Noto_Sans_Telugu({ variable: "--font-telugu", subsets: ["telugu"], weight: ["400", "600"] });
const devanagari = Noto_Sans_Devanagari({ variable: "--font-devanagari", subsets: ["devanagari"], weight: ["400", "600"] });

export const metadata: Metadata = {
  title: "FieldNote",
  description: "Speak once, four systems update. A voice co-pilot for field technicians.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "FieldNote", statusBarStyle: "default" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icon-192.png", sizes: "192x192" }], apple: "/apple-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#3370F7",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // The keyboard shrinks the layout, so the type bar stays above it.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: browser extensions add attributes to <html> before React loads
    // (e.g. webcrx=""). This only silences attribute differences on this one tag.
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${mono.variable} ${telugu.variable} ${devanagari.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <Backdrop />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
