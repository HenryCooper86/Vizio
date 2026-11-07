import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { obstacleCar } from "../examples/obstacleCar";
import { partsListCsv } from "../export/csv";
import { summaryHtml } from "../export/summary";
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

  it("speaks Chinese", async () => {
    render(
      <LangProvider initial="zh">
        <Harness />
      </LangProvider>,
    );
    expect(screen.getByRole("group", { name: "购买链接的店铺" })).toBeInTheDocument();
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
    expect(partsListCsv(d, "usd", "en", "jd")).toBe(partsListCsv(d, "usd", "en"));
    expect(partsListCsv(d)).toContain("https://search.jd.com/Search?keyword=");
    expect(summaryHtml(d, "cny", "zh", "jd")).toBe(summaryHtml(d, "cny", "zh"));
  });
});
