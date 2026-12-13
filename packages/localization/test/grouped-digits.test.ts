import { describe, expect, it } from "vitest";

import { compactIban, groupIbanForDisplay, toGroupedPersianDigits } from "../src";

describe("grouped Persian digits", () => {
  it("groups thousands in Persian digits without arithmetic", () => {
    expect(toGroupedPersianDigits("1250000000")).toBe("۱٬۲۵۰٬۰۰۰٬۰۰۰");
    expect(toGroupedPersianDigits(480)).toBe("۴۸۰");
    expect(toGroupedPersianDigits("1000")).toBe("۱٬۰۰۰");
  });

  it("keeps every digit of an amount past the safe-integer range", () => {
    expect(toGroupedPersianDigits("100000000000000000001")).toBe(
      "۱۰۰٬۰۰۰٬۰۰۰٬۰۰۰٬۰۰۰٬۰۰۰٬۰۰۱",
    );
  });

  it("groups only the whole part of a weight and uses the Persian decimal mark", () => {
    expect(toGroupedPersianDigits("1125.350")).toBe("۱٬۱۲۵٫۳۵۰");
  });

  it("accepts digits that are already Persian", () => {
    expect(toGroupedPersianDigits("۱۲۳۴۵")).toBe("۱۲٬۳۴۵");
  });

  it("passes anything that is not a plain number through without guessing", () => {
    expect(toGroupedPersianDigits("-5000")).toBe("-۵۰۰۰");
    expect(toGroupedPersianDigits("1e9")).toBe("۱e۹");
    expect(toGroupedPersianDigits("")).toBe("");
  });
});

describe("IBAN display grouping", () => {
  it("groups in fours and never changes a character", () => {
    const iban = "IR820540102680020817909002";
    const shown = groupIbanForDisplay(iban);
    expect(shown).toBe("IR82 0540 1026 8002 0817 9090 02");
    expect(shown.replace(/ /gu, "")).toBe(iban);
  });
});

describe("IBAN as typed", () => {
  // `iban` on a beneficiary keeps what the trader typed. What is copied into a bank's app and
  // what is shown must be the account, written the one way a bank reads it.
  it("folds Persian digits, drops spaces and bidi marks, and upper-cases", () => {
    expect(compactIban("ir۸۲ ۰۵۴۰ ۱۰۲۶ ۸۰۰۲ ۰۸۱۷ ۹۰۹۰ ۰۲")).toBe("IR820540102680020817909002");
    expect(compactIban("\u200EIR82-0540-1026-8002-0817-9090-02\u200F")).toBe(
      "IR820540102680020817909002",
    );
  });

  it("groups the folded form", () => {
    expect(groupIbanForDisplay("ir۸۲ ۰۵۴۰۱۰۲۶۸۰۰۲۰۸۱۷۹۰۹۰۰۲")).toBe("IR82 0540 1026 8002 0817 9090 02");
  });

  it("does not pretend to validate", () => {
    expect(compactIban("not an iban")).toBe("NOTANIBAN");
  });
});
