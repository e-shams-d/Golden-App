"use client";

import { t, toPersianDigits } from "@gold/localization";
import { FileUploadPanel, SecureFileViewer, type UploadOutcome } from "@gold/ui";
import { useCallback, useState } from "react";

import { TraderShell } from "../../components/trader-shell";
import { RECEIPT_LIMITS, loadFileBytes, uploadReceipt } from "../../src/evidence";

/**
 * Where a goldsmith attaches a payment receipt, and sees it back.
 *
 * **This screen exists so the two components have a caller that is not a test.** M3 shipped
 * five mechanisms that were complete, tested and imported nowhere, and M4's own plan makes
 * the same demand of its frontend: a component with only an acceptance test is a component
 * nobody has actually used. `apps/trader-pwa/test/evidence-screen.test.tsx` asserts that
 * this file imports both.
 *
 * The upload lands in `quarantined` on any deployment without a scanner configured, which
 * is every deployment today. That is not a failure and the panel says so in different
 * words — a person told their receipt failed will send it again, and a person told it is
 * held for review will ask somebody.
 */

export default function EvidencePage() {
  const [uploaded, setUploaded] = useState<string | null>(null);

  const upload = useCallback(async (file: File, signal: AbortSignal): Promise<UploadOutcome> => {
    const result = await uploadReceipt(file, signal);
    if (result.status === "available") {
      setUploaded(result.id);
      return { status: "available", fileId: result.id };
    }
    // Quarantined is the ordinary outcome while no scanner is configured, so the id is
    // kept either way: the uploader may still read back what they sent, which is how they
    // check they sent the right thing.
    setUploaded(result.id);
    return { status: "quarantined", fileId: result.id };
  }, []);

  return (
    <TraderShell>
      {/* A `section`, not a `main`: `packages/ui/src/application-shell.tsx:167` already renders
          the page's one `<main id="main-content">`, and a second inside it gives the page two
          main landmarks — a screen reader's "skip to main" then has two destinations and the
          document outline no single body. `/login` and `/register` keep their own `main`
          correctly, because neither is inside the shell. */}
      <section className="trader-page sm:mx-auto sm:w-full sm:max-w-2xl">
        <h1 className="text-3xl font-black">بارگذاری رسید پرداخت</h1>
        <p className="mt-3 leading-8 text-muted">
          {t("trader.evidence.description")}
        </p>

        <div className="mt-6 rounded-card border border-default bg-raised p-4 sm:p-5">
          <FileUploadPanel
            acceptedMediaTypes={RECEIPT_LIMITS.acceptedMediaTypes}
            maxBytes={RECEIPT_LIMITS.maxBytes}
            upload={upload}
            labels={{
              choose: "انتخاب فایل",
              uploading: "در حال ارسال…",
              cancel: "انصراف",
              retry: "تلاش دوباره",
              available: "فایل رسید با موفقیت بارگذاری شد.",
              quarantined:
                "فایل رسید بارگذاری شد و برای بررسی امنیتی نگه داشته شده است. این پیام به معنی تأیید پرداخت نیست.",
              failed: "ارسال انجام نشد.",
              tooLarge: "حجم فایل بیش از حد مجاز است.",
              guidance: (types, megabytes) =>
                `فرمت‌های مجاز: ${friendlyFormats(types)} — حداکثر ${toPersianDigits(megabytes)} مگابایت`,
            }}
          />
        </div>

        {uploaded !== null && (
          <section className="mt-6 flex flex-col gap-3 border-t border-default pt-6">
            <h2 className="text-xl font-black">پیش‌نمایش</h2>
            <SecureFileViewer
              fileId={uploaded}
              load={loadFileBytes}
              labels={{
                loading: "در حال بارگذاری…",
                processing: "در حال آماده‌سازی پیش‌نمایش…",
                expired: "این فایل در دسترس نیست.",
                retry: "تلاش دوباره",
                alt: "رسید بارگذاری‌شده",
                downloadOnly:
                  "برای حفظ امنیت، این نوع فایل داخل برنامه نمایش داده نمی‌شود.",
                download: "دریافت فایل رسید",
              }}
            />
          </section>
        )}
      </section>
    </TraderShell>
  );
}

/**
 * The server's media types as the names a person knows from their phone's file picker.
 *
 * "application/pdf، image/jpeg" is the wire spelling, and on a receipt screen it read as an
 * error message. An unknown type is shown as it came rather than dropped: the server's list
 * stays the authority on what is accepted, this only renames what it already said.
 */
const FORMAT_NAMES: Readonly<Record<string, string>> = {
  "application/pdf": "PDF",
  "image/jpeg": "JPG",
  "image/png": "PNG",
  "image/webp": "WEBP",
  "image/heic": "HEIC",
};

function friendlyFormats(types: string): string {
  return types
    .split("، ")
    .map((type) => FORMAT_NAMES[type.trim()] ?? type)
    .join("، ");
}
