import { t } from "@gold/localization";
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    // A stable identity for the installed app, so a later change of `start_url` does not
    // make Android treat it as a second app.
    id: "/",
    name: t("trader.appName"),
    short_name: t("trader.appShortName"),
    description: t("trader.shellDescription"),
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f6f4ef",
    theme_color: "#15130f",
    lang: "fa",
    dir: "rtl",
    // PNGs beside the SVG. Android's installer (the WebAPK Chrome builds), a Capacitor
    // wrapper's launcher icon and most mini-app hosts read 192px and 512px PNGs and ignore an
    // SVG, so an install there fell back to a screenshot of the page. The maskable pair is the
    // same drawing without the rounded square: the launcher applies its own mask, and the mark
    // sits inside the 80% safe zone. All five are rasterised from `app-icon.svg` unchanged.
    icons: [
      { src: "/icons/app-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-maskable-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
