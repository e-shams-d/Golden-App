import { describe, expect, it } from "vitest";

import {
  goldOrderStatusLabel,
  goldWeightUnitLabel,
  normalizeDigits,
  paymentRequestStatusLabel,
  toPersianDigits,
} from "../src";

describe("digit normalization", () => {
  it("accepts Persian, Arabic and Latin digits without precision conversion", () => {
    expect(normalizeDigits("۱۲۳-٤٥٦-789")).toBe("123-456-789");
    expect(toPersianDigits("100000000000000000001")).toBe(
      "۱۰۰۰۰۰۰۰۰۰۰۰۰۰۰۰۰۰۰۰۱",
    );
  });
});

describe("trader-facing gold labels", () => {
  it("shows reviewed Persian labels while preserving an honest fallback", () => {
    expect(goldWeightUnitLabel("MITHQAL")).toBe("مثقال");
    expect(goldOrderStatusLabel("ready_for_dispatch")).toBe("آماده تحویل");
    expect(goldOrderStatusLabel("future_status")).toBe("future_status");
  });
});

describe("trader-facing payment request labels", () => {
  it("covers the complete server-owned request lifecycle", () => {
    const statuses = [
      "draft",
      "submitted_to_center",
      "under_accountant_review",
      "needs_trader_correction",
      "eligible_for_batching",
      "batched",
      "sent_to_bank",
      "partially_paid",
      "paid",
      "failed",
      "retry_required",
      "result_ready_for_trader",
      "result_published",
      "trader_acknowledged",
      "trader_disputed",
      "cancelled",
      "closed",
    ] as const;

    for (const status of statuses) expect(paymentRequestStatusLabel(status)).not.toBe(status);
    expect(paymentRequestStatusLabel("future_status")).toBe("future_status");
  });
});
