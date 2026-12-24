import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Instrument_Sans } from "next/font/google";
import "./globals.css";
import { AppHeader } from "@/components/AppHeader";
import { FastLaunch } from "@/components/FastLaunch";

const display = Bricolage_Grotesque({
  weight: ["700"],
  subsets: ["latin"],
  variable: "--font-bricolage",
});
const sans = Instrument_Sans({
  weight: ["400", "500", "600"],
  subsets: ["latin"],
  variable: "--font-instrument",
});

export const metadata: Metadata = {
  title: "Leber Family Meals",
  description: "The Leber household meal planner.",
};

// `cover` lets the phone tab bar sit in the home-indicator area.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Set the theme class before paint to avoid a flash. Default is light; only an
// explicit stored choice of "dark" turns it on.
const noFlash = `try{if(localStorage.getItem('theme')==='dark'){document.documentElement.classList.add('dark')}}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${sans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <script dangerouslySetInnerHTML={{ __html: noFlash }} />
        <AppHeader />
        {children}
        <FastLaunch />
      </body>
    </html>
  );
}
