import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import localFont from "next/font/local";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/shared/theme-provider";
import { VoiceGuideCaptionBar } from "@/components/shared/voice-guide";
import { VoiceFeedbackPrefSync } from "@/components/shared/voice-feedback-pref-sync";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const vazirmatn = localFont({
  src: [
    { path: "./fonts/Vazirmatn-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/Vazirmatn-Medium.woff2", weight: "500", style: "normal" },
    { path: "./fonts/Vazirmatn-SemiBold.woff2", weight: "600", style: "normal" },
    { path: "./fonts/Vazirmatn-Bold.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-vazirmatn",
  display: "swap",
});

export const metadata: Metadata = {
  title: "FocusOS — از ایده تا نتیجه واقعی",
  description:
    "سیستم مدیریت اجرای شخصی: از ثبت ایده تا اجرای واقعی و نتیجه‌ی قابل اندازه‌گیری",
  // Creator attribution (decision #47) — locked by tests/unit/attribution.test.ts;
  // removal from any standard surface must break the build, not slip silently.
  authors: [{ name: "Dr.Hamid" }],
  creator: "Dr.Hamid",
  publisher: "Dr.Hamid",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-64.png", sizes: "64x64", type: "image/png" },
    ],
    apple: "/icon-192.png",
  },
  // Installable app (decision #41): Persian RTL standalone PWA manifest.
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "FocusOS", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#688B78",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // The middleware stamps this per-request nonce on the request headers.
  // The inline boot script MUST carry it: the CSP allows only nonce-authorized
  // inline scripts ('strict-dynamic' ignores 'self'), so an un-stamped script
  // is silently blocked and the dark-first default never paints.
  const nonce = (await headers()).get("x-focusos-nonce") ?? undefined;

  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <body
        className={`${vazirmatn.variable} antialiased bg-background text-foreground`}
      >
        {/* Applies the persisted theme class BEFORE first paint — no flash. */}
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }}
          suppressHydrationWarning
        />
        <ThemeProvider>
          {children}
          {/* Global voice-guide caption bar (decision #21) — renders nothing
              unless a guide is actually playing; works on every route,
              including the guest auth pages outside the app shell. */}
          <VoiceGuideCaptionBar />
          {/* Per-device spoken-feedback preference (decision #23) — applies
              before anything can announce, on every route including the
              guest pages. */}
          <VoiceFeedbackPrefSync />
          <Toaster position="top-center" richColors />
        </ThemeProvider>
      </body>
    </html>
  );
}
