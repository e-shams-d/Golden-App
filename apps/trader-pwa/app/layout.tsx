import { t } from "@gold/localization";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { Providers } from "../components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: t("trader.appName"),
    template: `%s | ${t("trader.appName")}`,
  },
  description: t("trader.shellDescription"),
  applicationName: t("trader.appName"),
  manifest: "/manifest.webmanifest",
  // iOS reads neither the manifest's icons nor its display mode: without these, "Add to Home
  // Screen" showed a page thumbnail and opened in Safari's chrome. `black`, so the installed
  // app's status bar is the same dark ink on iOS as the theme colour below already makes it
  // on Android; `default` had made the two platforms disagree.
  icons: { apple: "/icons/apple-touch-icon.png" },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black",
    title: t("trader.appShortName"),
  },
  // Safari on iOS turns a long run of digits into a phone link. Here those runs are bank
  // tracking numbers, request numbers and IBANs, and a tap on one dialled it. The centre's
  // number on the recovery screens is an explicit `tel:` link and is unaffected.
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#15130f",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Chrome on Android shrinks the layout when the keyboard opens, as iOS, Capacitor and the
  // mini-app webviews already do, so a field and its button can always scroll into view.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="fa" dir="rtl">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
