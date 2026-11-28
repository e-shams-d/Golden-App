import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ApplicationShell, StateView } from "../src";

describe("accessible shared foundation", () => {
  it("renders a skip link, navigation landmark and main landmark", () => {
    const html = renderToStaticMarkup(
      <ApplicationShell
        appName="سامانه"
        navigation={[{ href: "/", label: "خانه" }]}
        navigationLabel="ناوبری اصلی"
        skipToContentLabel="رفتن به محتوا"
        variant="trader"
      >
        <StateView description="شرح" kind="empty" title="عنوان" />
      </ApplicationShell>,
    );

    expect(html).toContain('href="#main-content"');
    expect(html).toContain("<nav");
    expect(html).toContain("<main");
    expect(html).toContain('role="status"');
  });

  it("keeps a large trader navigation reachable without crowding the bottom bar", () => {
    const navigation = [
      { href: "/", label: "خانه" },
      { href: "/requests", label: "درخواست‌ها" },
      { href: "/gold-orders", label: "طلا" },
      { href: "/profile", label: "حساب" },
      { href: "/notifications", label: "اعلان‌ها" },
      { href: "/beneficiaries", label: "ذی‌نفعان" },
      { href: "/evidence", label: "رسیدها" },
      { href: "/password", label: "گذرواژه" },
    ] as const;

    const html = renderToStaticMarkup(
      <ApplicationShell
        appName="سامانه"
        currentPath="/beneficiaries/one"
        moreNavigationLabel="بیشتر"
        navigation={navigation}
        navigationLabel="ناوبری اصلی"
        skipToContentLabel="رفتن به محتوا"
        variant="trader"
      >
        <p>محتوا</p>
      </ApplicationShell>,
    );

    expect(html).toContain("<details");
    expect(html).toContain("بیشتر");
    expect(html).toContain("trader-navigation-more-panel");
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    for (const item of navigation) expect(html).toContain(`href="${item.href}"`);
  });

  it("does not show an empty protected navigation to anonymous traders", () => {
    const html = renderToStaticMarkup(
      <ApplicationShell
        appName="سامانه"
        navigation={[]}
        navigationLabel="ناوبری اصلی"
        skipToContentLabel="رفتن به محتوا"
        variant="trader"
      >
        <p>ورود</p>
      </ApplicationShell>,
    );

    expect(html).not.toContain("<nav");
    expect(html).toContain("trader-shell-main--without-navigation");
  });
});
