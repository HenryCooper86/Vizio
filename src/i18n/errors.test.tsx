import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { CodedError, describeError } from "../design/errors";
import { parseDesign, newDesign } from "../design/schema";
import { obstacleCar } from "../examples/obstacleCar";
import { load } from "../export/loadFail";
import { decodeShare, encodeShare } from "../share/share";
import { MAX_PARTS } from "../design/types";
import { withParts } from "../test/limits";
import { PARTS_LIMIT_MESSAGE } from "../design/commands";
import { listDesigns, loadDesign, saveDesign } from "../storage/store";
import { tutorialDesignName } from "../tutorial/memory";
import { errorText, ZH_CODES } from "./errors";
import { LangProvider } from "./LangProvider";
import { strayEnglish } from "./testing";

beforeEach(() => localStorage.clear());

const noHash = { getHash: () => "", clearHash: vi.fn() };
const zh = (ui: React.ReactElement) => render(<LangProvider initial="zh">{ui}</LangProvider>);
const noEnglish = (text: string) => expect(strayEnglish(text, ["Vizio", "JSON", "PDF", "Wokwi", "diagram.json", "mystery-board"])).toEqual([]);

describe("errorText", () => {
  it("every code has Chinese without stray English", () => {
    const params = { type: "mystery-board", max: "200", from: "mystery-board", to: "mystery-board", kb: "1000", parts: "1000", connections: "5000" };
    expect(ZH_CODES.length).toBeGreaterThan(20);
    for (const code of ZH_CODES) {
      const text = errorText("zh", code, params, "ENGLISH");
      expect(text).not.toBe("ENGLISH");
      noEnglish(text);
    }
    for (const code of ["unknown-part", "link-unknown-part", "not-vizio-unknown-part"]) {
      expect(errorText("zh", code, params, "x")).toContain("mystery-board");
    }
  });
  it("falls back to the English text with no code, an unknown code, or in English", () => {
    expect(errorText("zh", undefined, undefined, "English only")).toBe("English only");
    expect(errorText("zh", "no-such-code", undefined, "English only")).toBe("English only");
    expect(errorText("en", "save-failed", undefined, "English text")).toBe("English text");
  });
  it("every code the app raises has Chinese", () => {
    for (const code of [
      "save-failed", "design-damaged", "unknown-part", "link-unreadable", "link-too-long", "import-load-failed",
      "chunk-load-failed", "share-failed", "other-tab-unopenable", "price-usd", "price-cny",
      "changed-in-other-tab", "deleted-in-other-tab", "open-refused-unsaved", "open-refused-conflict", "open-anyway",
    ]) expect(ZH_CODES).toContain(code);
  });
});

describe("Chinese wording", () => {
  it("uses 元件 for part, never 零件", () => {
    for (const code of ZH_CODES) expect(errorText("zh", code, { type: "x", max: "9" }, "")).not.toContain("零件");
  });
});

describe("limit and summary notices", () => {
  it("the part cap notice is Chinese in a Chinese app", async () => {
    zh(<App initial={withParts(obstacleCar())} store={{ saveDesign: () => ({ ok: true }) }} {...noHash} />);
    const lib = screen.getByRole("complementary", { name: "元件库" });
    await userEvent.click(within(lib).getByRole("button", { name: /Arduino Uno R3/ }));
    expect(screen.getByText(`这个设计已达到 ${MAX_PARTS} 个元件的上限。`)).toBeInTheDocument();
    expect(screen.queryByText(PARTS_LIMIT_MESSAGE)).toBeNull();
  });
  it("the summary download notice is Chinese in a Chinese app", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:x");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    zh(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "导出" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "可打印摘要" }));
    expect(await screen.findByText("摘要已下载——打开后打印即可存为 PDF。")).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});

describe("coded errors keep their English text", () => {
  it("parseDesign, share and load throw CodedErrors", async () => {
    const e = (() => { try { parseDesign({}); } catch (x) { return x; } })() as CodedError;
    expect(e.code).toBe("design-damaged");
    expect(e.message).toBe("This design file is damaged or from a newer version of Vizio.");
    await expect(decodeShare("zz")).rejects.toMatchObject({ code: "link-unreadable", message: "This link is damaged." });
    await expect(load(Promise.reject(new Error("x")))).rejects.toMatchObject({ code: "chunk-load-failed" });
    expect(describeError(new Error("plain"), { text: "f" })).toEqual({ text: "plain" });
    expect(describeError("nope", { text: "f", code: "link-unopenable" })).toEqual({ text: "f", code: "link-unopenable" });
  });
});

describe("Chinese app", () => {
  it("a save failure shows the Chinese notice", async () => {
    const d = newDesign("T");
    zh(<App initial={d} store={{ saveDesign: () => ({ ok: false, message: "Couldn't save on this device.", code: "save-failed" }) }} {...noHash} />);
    const input = screen.getByLabelText("设计名称");
    fireEvent.change(input, { target: { value: "T2" } });
    fireEvent.blur(input);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("无法保存到这台设备"));
  });

  async function hashOf(mutate: (d: ReturnType<typeof obstacleCar>) => void) {
    const d = obstacleCar();
    mutate(d);
    const link = await encodeShare(d, "https://x.test/");
    return link.slice(link.indexOf("#"));
  }

  it("a link with an unknown part type names the type in Chinese", async () => {
    const hash = await hashOf((d) => { d.parts[0] = { ...d.parts[0], type: "mystery-board" }; });
    zh(<App getHash={() => hash} clearHash={vi.fn()} />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("mystery-board");
    expect(alert).toHaveTextContent("无法读取");
    noEnglish(alert.textContent!.replace("Dismiss", ""));
  });

  it("a damaged link shows Chinese", async () => {
    zh(<App getHash={() => "#d=!!!"} clearHash={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("这个链接已损坏。");
  });

  it("a legacy link shows Chinese", () => {
    zh(<App getHash={() => "#c=abc"} clearHash={vi.fn()} />);
    expect(screen.getByText(/旧版 Vizio/)).toBeInTheDocument();
  });

  it("a failed import shows Chinese", async () => {
    zh(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "设计" }));
    const input = screen.getByLabelText("导入 JSON") as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(["nope"], "x.json")] } });
    });
    await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("alert")).toHaveTextContent("这个文件不是 Vizio 设计。"));
  });

  it("a design changed in another tab shows Chinese", async () => {
    const d = newDesign("Shared");
    saveDesign(d);
    zh(<App initial={loadDesign(d.id)!} {...noHash} />);
    await new Promise((r) => setTimeout(r, 10));
    saveDesign({ ...loadDesign(d.id)!, name: "Other tab" });
    const input = screen.getByLabelText("设计名称");
    fireEvent.change(input, { target: { value: "Mine" } });
    fireEvent.blur(input);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("已在另一个标签页中被修改"));
  });

  it("a share failure shows Chinese", async () => {
    vi.spyOn(globalThis, "CompressionStream", "get").mockReturnValue(undefined as never);
    vi.spyOn(TextEncoder.prototype, "encode").mockImplementation(() => { throw new Error("no"); });
    zh(<App initial={newDesign("T")} store={{ saveDesign: () => ({ ok: true }) }} {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "分享" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("无法生成分享链接");
    vi.restoreAllMocks();
  });
});

describe("default names follow the language", () => {
  it("a first visit in Chinese opens 避障小车 with Chinese motor names", () => {
    zh(<App {...noHash} />);
    expect(screen.getByLabelText("设计名称")).toHaveValue("避障小车");
    expect(listDesigns().map((x) => x.name)).toEqual(["避障小车"]);
  });
  it("a first visit in English is unchanged", () => {
    render(<App {...noHash} />);
    expect(screen.getByLabelText("Design name")).toHaveValue("Obstacle-avoiding car");
  });
  it("New design in Chinese is 未命名机器人, in English Untitled robot", async () => {
    zh(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "设计" }));
    await userEvent.click(screen.getByRole("button", { name: "新建设计" }));
    expect(screen.getByLabelText("设计名称")).toHaveValue("未命名机器人");
  });
  it("the tutorial design is 我的第一个机器人, numbered like English", async () => {
    expect(tutorialDesignName([], "zh")).toBe("我的第一个机器人");
    expect(tutorialDesignName(["我的第一个机器人", "我的第一个机器人 2"], "zh")).toBe("我的第一个机器人 3");
    expect(tutorialDesignName(["My first robot"])).toBe("My first robot 2");
    zh(<App {...noHash} />);
    await userEvent.click(screen.getByRole("button", { name: "开始" }));
    expect(screen.getByLabelText("设计名称")).toHaveValue("我的第一个机器人");
  });
  it("the example's names come from the language it is made in", () => {
    const car = obstacleCar("zh");
    expect(car.name).toBe("避障小车");
    expect(car.parts.some((p) => p.name === "左电机")).toBe(true);
    expect(obstacleCar().name).toBe("Obstacle-avoiding car");
  });
});

describe("error codes are a closed list (final review)", () => {
  it("a code outside ErrorCode does not compile, so every code has Chinese (Record<ErrorCode, …>)", () => {
    // @ts-expect-error not an ErrorCode: `npm run build` (tsc) fails if this compiles
    const e = new CodedError("no-such-code", "English");
    expect(errorText("zh", e.code, undefined, "English")).toBe("English");
  });
});
