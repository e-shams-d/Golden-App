import { t } from "@gold/localization";
import { BidiText } from "@gold/ui";

import { CENTRE_PHONE, CENTRE_PHONE_HREF } from "../src/recovery";

/**
 * The centre's number on the recovery screens: for the person nobody called back.
 *
 * A `tel:` link, because on a phone the number is something to press rather than to copy.
 * `BidiText` keeps the dashes and digits in the order they are dialled inside a
 * right-to-left sentence.
 */
export function CentrePhone() {
  return (
    <div className="mt-6 rounded-card border border-default bg-subtle p-4 leading-7">
      <p>{t("trader.recovery.centrePhoneNote")}</p>
      <p className="mt-2 font-bold">
        {t("trader.recovery.centrePhoneLabel")}{" "}
        <a
          className="inline-flex min-h-11 items-center underline underline-offset-4"
          href={CENTRE_PHONE_HREF}
        >
          <BidiText>{CENTRE_PHONE}</BidiText>
        </a>
      </p>
    </div>
  );
}
