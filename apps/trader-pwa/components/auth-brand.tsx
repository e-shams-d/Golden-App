import { t } from "@gold/localization";

/**
 * The app's mark and name above the sign-in and registration forms.
 *
 * Before it, the first screen a goldsmith saw after installing the app was a bare form
 * titled «ورود طلافروش», with nothing to say which service it signs in to. Every bank and
 * wallet app opens on its own mark; on a phone with several finance apps that is how a
 * person checks they are in the right one before typing a password.
 *
 * The icon is the installed app's own (`public/icons`), served from this origin, and is
 * decorative: the name beside it is the text.
 */
export function AuthBrand() {
  return (
    <div className="trader-auth-brand mx-auto mb-6 flex w-full max-w-md flex-col items-center gap-3 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element -- a 64px static icon from public/, nothing for next/image to optimise */}
      <img alt="" className="size-16 rounded-card" height={64} src="/icons/icon-192.png" width={64} />
      <p className="text-lg font-black text-primary">{t("trader.appShortName")}</p>
    </div>
  );
}
