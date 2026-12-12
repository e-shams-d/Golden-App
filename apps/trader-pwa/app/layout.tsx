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
  // Screen" showed a page thumbnail and opened in Safari's chrome. `default` keeps dark status
  // text on a light bar, matching the shell's light header.
  icons: { apple: "/icons/apple-touch-icon.png" },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: t("trader.appShortName"),
  },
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
