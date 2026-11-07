import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { obstacleCar } from "../examples/obstacleCar";
import { partsListCsv } from "../export/csv";
import { summaryHtml } from "../export/summary";
import App from "../App";
import { LangProvider } from "../i18n/LangProvider";
import { PartsList } from "./PartsList";
import { useShop } from "./useShop";

function Harness() {
  const [shop, setShop] = useShop();
  return <PartsList design={obstacleCar()} readOnly={false} currency="usd" onCurrency={() => {}} shop={shop} onShop={setShop} onApply={() => {}} />;
}

const hrefs = () => screen.getAllByRole("link", { name: /^Buy |^在/ }).map((a) => a.getAttribute("href") ?? "");

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("shop choice", () => {
  it("links to JD by default", () => {
    render(<Harness />);
    expect(hrefs().length).toBeGreaterThan(0);
    for (const h of hrefs()) expect(h).toContain("search.jd.com");
    expect(screen.getByRole("button", { name: "JD" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("link", { name: /on JD search/ })[0]).toHaveAttribute("title", "JD may ask you to sign in first.");
  });

  it("Taobao changes every link, its name and its note, and is remembered", async () => {
    const { unmount } = render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Taobao" }));
    for (const h of hrefs()) expect(h).toContain("s.taobao.com/search?q=");
    const link = screen.getAllByRole("link", { name: /on Taobao search/ })[0];
    expect(link).toHaveAttribute("title", "Taobao may ask you to sign in first.");
    expect(screen.queryAllByRole("link", { name: /JD/ })).toHaveLength(0);
    unmount();
    render(<Harness />);
    for (const h of hrefs()) expect(h).toContain("s.taobao.com");
  });

  it("still works for the visit when storage is blocked", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Taobao" }));
    for (const h of hrefs()) expect(h).toContain("s.taobao.com");
  });

  it("hides the shop switch when no handler is given, and shows it with one", () => {
    const { unmount } = render(<PartsList design={obstacleCar()} readOnly={false} currency="usd" onCurrency={() => {}} onApply={() => {}} />);
    expect(screen.queryByRole("group", { name: "Shop for Buy links" })).toBeNull();
    expect(screen.getByRole("group", { name: "Currency" })).toBeInTheDocument();
    unmount();
    render(<Harness />);
    expect(screen.getByRole("group", { name: "Shop for Buy links" })).toBeInTheDocument();
  });

  it("makes both switches touch-sized on phones", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync("src/styles.css", "utf8");
    const touch = css.slice(css.indexOf("@media (max-width: 759px), (pointer: coarse)"));
    expect(touch).toMatch(/\.currency-switch button\s*\{[^}]*min-height:\s*44px/);
  });

  it("speaks Chinese", async () => {
    render(
      <LangProvider initial="zh">
        <Harness />
      </LangProvider>,
    );
    expect(screen.getByRole("group", { name: "购买链接的平台" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "京东" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "淘宝" }));
    const link = screen.getAllByRole("link", { name: /在淘宝搜索/ })[0];
    expect(link).toHaveAttribute("title", "淘宝可能会先要求你登录。");
  });

  it("the CSV and the summary follow the shop, and default output is unchanged", () => {
    const d = obstacleCar();
    expect(partsListCsv(d, "usd", "en", "taobao")).toContain("https://s.taobao.com/search?q=");
    expect(partsListCsv(d, "usd", "en", "taobao")).not.toContain("search.jd.com");
    expect(summaryHtml(d, "usd", "en", "taobao")).toContain("https://s.taobao.com/search?q=");
    expect(summaryHtml(d, "usd", "en", "taobao")).not.toContain("search.jd.com");
    // The Uno's exact links: JD is what the default has always produced.
    const q = encodeURIComponent("Arduino UNO R3 开发板 原装");
    const jd = `https://search.jd.com/Search?keyword=${q}&enc=utf-8`;
    const tb = `https://s.taobao.com/search?q=${q}`;
    expect(partsListCsv(d)).toContain(jd);
    expect(summaryHtml(d)).toContain(jd.replace("&", "&amp;"));
    expect(partsListCsv(d, "usd", "en", "taobao")).toContain(tb);
    expect(summaryHtml(d, "usd", "en", "taobao")).toContain(tb);
  });

  it("the App passes the chosen shop on to the CSV export", async () => {
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const csv = await import("../export/csv");
    const spy = vi.spyOn(csv, "partsListCsv");
    render(<App initial={obstacleCar()} store={{ saveDesign: () => ({ ok: true }) }} />);
    const tab = screen.queryByRole("tab", { name: "Parts list" });
    if (tab) await userEvent.click(tab);
    await userEvent.click(screen.getByRole("button", { name: "Taobao" }));
    await userEvent.click(screen.getAllByRole("button", { name: "Export" })[0]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Parts list (CSV)" }));
    await vi.waitFor(() => expect(spy).toHaveBeenCalled());
    expect(spy.mock.calls[0][3]).toBe("taobao");
  });
});
