// The console panel with Vizio Lab: on the Pi 5 LiDAR example, with a fake
// WebSocket standing for the companion (and a stub for the xterm chunk, which
// needs a real browser). Without a companion the scripted REPL runs as ever;
// with one the terminal replaces it, edits and knobs reach the companion, and
// a board the Lab doesn't run shows none of it.

import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import { obstacleCar } from "../examples/obstacleCar";
import { pi5Lidar } from "../examples/pi5Lidar";
import { LangProvider } from "../i18n/LangProvider";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import App from "../App";
import ConsolePanel, { labCommand } from "./ConsolePanel";
import { FakeSocket } from "./lab/fakeSocket";
import { LAB_PROTOCOL, LAB_VERSION, labOutdated } from "./lab/protocol";
import pkg from "../../package.json";
import { LAB_DEADLINE_MS } from "./lab/client";
import { LAB_RETRY_MS } from "./useConsole";
import type { Design } from "../design/types";
import type { Warning } from "../checks/types";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { ReactNode } from "react";

const term = vi.hoisted(() => ({ mounts: 0, onData: null as null | ((d: string) => void), onResize: null as null | ((c: number, r: number) => void), written: [] as string[] }));
vi.mock("./lab/Terminal", async () => {
  const { useEffect } = await import("react");
  return {
    default: (p: { onData(d: string): void; onResize(c: number, r: number): void; subscribe(w: (d: string) => void): () => void; label: string }) => {
      useEffect(() => {
        term.mounts++;
        term.onData = p.onData;
        term.onResize = p.onResize;
        const off = p.subscribe((d) => term.written.push(d));
        p.onResize(100, 30);
        return off;
      }, []);
      return <div className="console-terminal" role="group" aria-label={p.label} />;
    },
  };
});

/** A Pi 5 with a button wired to GPIO16 and ground: the button's "Pressed" knob is a scene knob. */
function withButton(): Design {
  const b = builder();
  const pi = b.add("raspberry-pi-5");
  const btn = b.add("push-button-6mm");
  b.wire([pi, "pin36"], [btn, "p1"]);
  b.wire([pi, "pin6"], [btn, "p3"]);
  return b.design;
}

const COMMAND = `docker run --rm --init -p 127.0.0.1:7340:7340 ghcr.io/henrycooper86/vizio-lab:${LAB_VERSION}`;
const hello = { type: "hello", protocol: LAB_PROTOCOL, version: LAB_VERSION, arch: "arm64", family: "linux", boards: ["raspberry-pi-5"] };

beforeEach(() => {
  localStorage.clear();
  FakeSocket.all = [];
  term.mounts = 0;
  term.written = [];
  vi.stubGlobal("WebSocket", FakeSocket);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Harness({ design, lang = "en", open = true, preferredBoard = null, children }: { design: Design; lang?: "en" | "zh"; open?: boolean; preferredBoard?: string | null; children?: ReactNode }) {
  const warnings: Warning[] = runChecks(design, lang);
  return (
    <LangProvider initial={lang}>
      <ConsolePanel design={design} warnings={warnings} lang={lang} open={open} preferredBoard={preferredBoard} onVisuals={() => {}} />
      {children}
    </LangProvider>
  );
}
const sentTypes = (s: FakeSocket) => s.sent.map((x) => JSON.parse(x).type as string);
const designsSent = (s: FakeSocket) => s.sent.map((x) => JSON.parse(x)).filter((m) => m.type === "design");
const connect = async () => {
  await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
  const s = FakeSocket.all[0];
  act(() => {
    s.open();
    s.receive(hello);
  });
  return s;
};

describe("Vizio Lab in the console panel", () => {
  it("without a companion: the status block and command show, and the scripted REPL still runs", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<Harness design={pi5Lidar()} />);
    expect(await screen.findByText("Looking for Vizio Lab…")).toBeInTheDocument();
    await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
    act(() => void vi.advanceTimersByTime(LAB_DEADLINE_MS + 100));
    expect(await screen.findByText("Vizio Lab for the Linux boards isn't running on this computer.")).toBeInTheDocument();
    expect(screen.getByText(COMMAND)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lab" })).toHaveAttribute("aria-pressed", "true");
    const input = screen.getByLabelText("Console input");
    await userEvent.type(input, "print(1){Enter}");
    expect(screen.getByRole("log").textContent).toContain("print(1)");
    expect(within(screen.getByRole("log")).getAllByText("1").length).toBeGreaterThan(0);
    // It looks again every 5 s.
    act(() => void vi.advanceTimersByTime(LAB_RETRY_MS));
    await waitFor(() => expect(FakeSocket.all).toHaveLength(2));
  });

  it("connected: the terminal replaces the log, one design is sent, an edit sends one more after the debounce", async () => {
    const d0 = pi5Lidar();
    const { rerender } = render(<Harness design={d0} />);
    const s = await connect();
    expect(await screen.findByRole("group", { name: "Vizio Lab terminal" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Console input")).toBeNull();
    expect(designsSent(s)).toHaveLength(1);
    expect(designsSent(s)[0]).toMatchObject({ boardId: expect.any(String), lang: "en", cols: 80, rows: 24 });
    act(() => s.receive({ type: "ready", user: "pi", host: "lidar-scanner", uarts: [], setupFile: null }));
    expect(await screen.findByText(`Connected to Vizio Lab ${LAB_VERSION} · pi@lidar-scanner`)).toBeInTheDocument();

    // Typing and resizing travel; output arrives.
    act(() => term.onData?.("ls\r"));
    expect(s.sent.map((x) => JSON.parse(x)).find((m) => m.type === "term.in")).toEqual({ type: "term.in", data: "ls\r" });
    expect(sentTypes(s)).toContain("term.resize");
    act(() => s.receive({ type: "term.out", data: "hello" }));
    expect(term.written).toEqual(["hello"]);

    // Edits: nothing at once, one design after the debounce.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const d1 = addPart(d0, "push-button-6mm", { x: 40, y: 40 }).design;
    rerender(<Harness design={d1} />);
    expect(designsSent(s)).toHaveLength(1);
    act(() => void vi.advanceTimersByTime(300));
    expect(designsSent(s)).toHaveLength(2);
    act(() => s.receive({ type: "updated", uarts: [], setupFile: null }));
    expect(await screen.findByText(/Board updated from the design/)).toBeInTheDocument();
  });

  it("a knob sends scene; Restart sends restart; term.exit offers Restart", async () => {
    render(<Harness design={withButton()} />);
    const s = await connect();
    act(() => s.receive({ type: "ready", user: "pi", host: "h", uarts: [], setupFile: null }));
    await userEvent.click(await screen.findByRole("button", { name: "Pressed" }));
    await waitFor(() => expect(s.sent.map((x) => JSON.parse(x)).find((m) => m.type === "scene")).toMatchObject({ id: "pressed", value: true }));
    act(() => s.receive({ type: "term.exit", code: 0 }));
    expect(await screen.findByText(/The shell ended\./)).toBeInTheDocument();
    const restarts = screen.getAllByRole("button", { name: "Restart" });
    await userEvent.click(restarts[restarts.length - 1]);
    expect(sentTypes(s)).toContain("restart");
    expect(screen.queryByText(/The shell ended\./)).toBeNull();
  });

  it("choosing Scripted closes the socket and shows the scripted REPL; the choice is remembered", async () => {
    render(<Harness design={pi5Lidar()} />);
    const s = await connect();
    await userEvent.click(screen.getByRole("button", { name: "Scripted" }));
    expect(s.closed).toBe(true);
    expect(await screen.findByLabelText("Console input")).toBeInTheDocument();
    expect(screen.queryByText("Vizio Lab for the Linux boards isn't running on this computer.")).toBeNull();
    expect(localStorage.getItem("vizio-maker-v1:console-lab")).toBe("0");
  });

  it("a protocol mismatch shows the error and runs the scripted shell", async () => {
    render(<Harness design={pi5Lidar()} />);
    await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
    act(() => {
      FakeSocket.all[0].open();
      FakeSocket.all[0].receive({ ...hello, protocol: LAB_PROTOCOL + 1 });
    });
    expect(await screen.findByText(/different versions/)).toBeInTheDocument();
    expect(screen.getByLabelText("Console input")).toBeInTheDocument();
  });

  it("with no board there is no Lab UI and no socket", async () => {
    render(<Harness design={newDesign()} />);
    expect(screen.queryByRole("button", { name: "Lab" })).toBeNull();
    expect(screen.queryByText(/Vizio Lab/)).toBeNull();
    expect(FakeSocket.all).toHaveLength(0);
  });

  it("the car's Uno shows the avr command and connects on 7341", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<Harness design={obstacleCar()} />);
    await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
    expect(FakeSocket.all[0].url).toBe("ws://127.0.0.1:7341/");
    act(() => void vi.advanceTimersByTime(LAB_DEADLINE_MS + 100));
    expect(await screen.findByText("Vizio Lab for the Arduino Uno, Nano and Mega isn't running on this computer.")).toBeInTheDocument();
    expect(screen.getByText(`docker run --rm --init -p 127.0.0.1:7341:7340 ghcr.io/henrycooper86/vizio-lab-avr:${LAB_VERSION}`)).toBeInTheDocument();
    act(() => {
      FakeSocket.all[0].open();
      FakeSocket.all[0].receive({ ...hello, family: "avr", boards: ["arduino-uno-r3", "arduino-nano"] });
    });
    expect(await screen.findByRole("group", { name: "Vizio Lab terminal" })).toBeInTheDocument();
    expect(designsSent(FakeSocket.all[0])).toHaveLength(1);
  });

  it("a Pico 2 connects on 7343", async () => {
    const b = builder();
    b.add("pi-pico-2");
    render(<Harness design={b.design} />);
    await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
    expect(FakeSocket.all[0].url).toBe("ws://127.0.0.1:7343/");
    act(() => {
      FakeSocket.all[0].open();
      FakeSocket.all[0].receive({ ...hello, family: "pico", boards: ["pi-pico-2"] });
    });
    expect(await screen.findByRole("group", { name: "Vizio Lab terminal" })).toBeInTheDocument();
  });

  it("a Pico 2: the Real MicroPython / Scripted switch shows while looking and goes once the Lab is connected", async () => {
    const b = builder();
    b.add("pi-pico-2");
    render(<Harness design={b.design} />);
    await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
    expect(screen.getByRole("group", { name: "Python" })).toBeInTheDocument();
    act(() => {
      FakeSocket.all[0].open();
      FakeSocket.all[0].receive({ ...hello, family: "pico", boards: ["pi-pico-2"] });
    });
    expect(await screen.findByRole("group", { name: "Vizio Lab terminal" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Python" })).toBeNull();
  });

  it("?lab=PORT: the command and the socket use the page's port", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    window.history.pushState({}, "", "/?lab=7399");
    try {
      render(<Harness design={obstacleCar()} />);
      await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
      expect(FakeSocket.all[0].url).toBe("ws://127.0.0.1:7399/");
      expect(labCommand("avr")).toBe(`docker run --rm --init -p 127.0.0.1:7399:7340 ghcr.io/henrycooper86/vizio-lab-avr:${LAB_VERSION}`);
      act(() => void vi.advanceTimersByTime(LAB_DEADLINE_MS + 100));
      expect(await screen.findByText(labCommand("avr"))).toBeInTheDocument();
    } finally {
      window.history.pushState({}, "", "/");
    }
    expect(labCommand("avr")).toContain("127.0.0.1:7341:7340");
  });

  it("a wrong-family refusal names the image this board needs, whatever the message says", async () => {
    render(<Harness design={obstacleCar()} />);
    await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
    act(() => {
      FakeSocket.all[0].open();
      FakeSocket.all[0].receive({ type: "error", code: "wrong-family", message: "run ghcr.io/henrycooper86/vizio-lab-pico" });
    });
    expect(await screen.findByText(/is for other boards/)).toBeInTheDocument();
    expect(screen.getByText(`docker run --rm --init -p 127.0.0.1:7341:7340 ghcr.io/henrycooper86/vizio-lab-avr:${LAB_VERSION}`)).toBeInTheDocument();
    expect(screen.queryByText(/vizio-lab-pico/)).toBeNull();
  });

  it("switching the board to another family closes the session and looks on the new port", async () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const uno = b.add("arduino-uno-r3");
    render(<Harness design={b.design} preferredBoard={pi} />);
    const s = await connect();
    expect(s.url).toBe("ws://127.0.0.1:7340/");
    await userEvent.selectOptions(screen.getByRole("combobox"), uno);
    expect(s.closed).toBe(true);
    await waitFor(() => expect(FakeSocket.all).toHaveLength(2));
    expect(FakeSocket.all[1].url).toBe("ws://127.0.0.1:7341/");
  });

  it("speaks Chinese without stray English", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<Harness design={pi5Lidar("zh")} lang="zh" />);
    await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
    act(() => void vi.advanceTimersByTime(LAB_DEADLINE_MS + 100));
    expect(await screen.findByText("这台电脑上没有运行适用于Linux 主板的 Vizio Lab。")).toBeInTheDocument();
    // The Lab's own text (the scripted REPL's banner below it is Python's, in English). Product names and the command stay as they are.
    const text = [...document.querySelectorAll(".console-lab-status, .console-mode")].map((e) => e.textContent).join(" ");
    expect(strayEnglish(text.replace(COMMAND, ""), [...PART_TEXT_NAMES, "Vizio", "Lab", "Linux", "Docker", "Desktop", "OrbStack", "Safari", "Chrome", "npm", "run", "dev"])).toEqual([]);
  });

  it("a refusal before hello (busy) is worded and retried; another protocol is not retried", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<Harness design={pi5Lidar()} />);
    await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
    act(() => {
      FakeSocket.all[0].open();
      FakeSocket.all[0].receive({ type: "error", code: "busy", message: "too many sessions" });
    });
    expect(await screen.findByText(/busy with other tabs/)).toBeInTheDocument();
    expect(screen.queryByText("Vizio Lab for the Linux boards isn't running on this computer.")).toBeNull();
    act(() => void vi.advanceTimersByTime(LAB_RETRY_MS));
    await waitFor(() => expect(FakeSocket.all).toHaveLength(2));
    act(() => {
      FakeSocket.all[1].open();
      FakeSocket.all[1].receive({ ...hello, protocol: LAB_PROTOCOL + 1 });
    });
    expect(await screen.findByText(/different versions/)).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(LAB_RETRY_MS * 2));
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("a retry keeps showing the command instead of flipping back to Looking", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<Harness design={pi5Lidar()} />);
    await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
    act(() => void vi.advanceTimersByTime(LAB_DEADLINE_MS + 100));
    await screen.findByText("Vizio Lab for the Linux boards isn't running on this computer.");
    act(() => void vi.advanceTimersByTime(LAB_RETRY_MS));
    await waitFor(() => expect(FakeSocket.all).toHaveLength(2));
    expect(screen.queryByText("Looking for Vizio Lab…")).toBeNull();
    expect(screen.getByText("Vizio Lab for the Linux boards isn't running on this computer.")).toBeInTheDocument();
  });

  it("a late hello (after the deadline) connects and cancels the retry", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<Harness design={pi5Lidar()} />);
    await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
    act(() => void vi.advanceTimersByTime(LAB_DEADLINE_MS + 100));
    await screen.findByText("Vizio Lab for the Linux boards isn't running on this computer.");
    act(() => {
      FakeSocket.all[0].open();
      FakeSocket.all[0].receive(hello);
    });
    expect(await screen.findByRole("group", { name: "Vizio Lab terminal" })).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(LAB_RETRY_MS * 2));
    expect(FakeSocket.all).toHaveLength(1);
  });

  it("the terminal stays mounted, and the socket open, while the panel is closed", async () => {
    const d = pi5Lidar();
    const { rerender } = render(<Harness design={d} />);
    const s = await connect();
    await screen.findByRole("group", { name: "Vizio Lab terminal" });
    rerender(<Harness design={d} open={false} />);
    expect(document.querySelector('[aria-label="Vizio Lab terminal"]')).not.toBeNull();
    expect(term.mounts).toBe(1);
    expect(s.closed).toBe(false);
  });

  it("switching bottom tabs keeps the terminal mounted and the session connected", async () => {
    render(
      <LangProvider initial="en">
        <App initial={pi5Lidar()} />
      </LangProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Console" }));
    const s = await connect();
    await screen.findByRole("group", { name: "Vizio Lab terminal" });
    expect(term.mounts).toBe(1);
    await userEvent.click(screen.getByRole("tab", { name: "Pin table" }));
    expect(screen.queryByRole("group", { name: "Vizio Lab terminal" })).toBeNull();
    expect(document.querySelector('[aria-label="Vizio Lab terminal"]')).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Collapse panel" }));
    await userEvent.click(screen.getByRole("tab", { name: "Console" }));
    expect(await screen.findByRole("group", { name: "Vizio Lab terminal" })).toBeInTheDocument();
    expect(term.mounts).toBe(1);
    expect(s.closed).toBe(false);
    expect(FakeSocket.all).toHaveLength(1);
  });

  it("clicking another board's part in the diagram doesn't switch boards under a live session", async () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const uno = b.add("arduino-uno-r3");
    const d = b.design;
    const { rerender } = render(<Harness design={d} preferredBoard={pi} />);
    const s = await connect();
    rerender(<Harness design={d} preferredBoard={uno} />);
    expect(s.closed).toBe(false);
    expect(FakeSocket.all).toHaveLength(1);
    expect(screen.getByRole("combobox")).toHaveValue(pi);
  });
});

describe("Vizio Lab's version", () => {
  it("is package.json's, the tag lab/publish.sh gives the images", () => {
    expect(LAB_VERSION).toBe(pkg.version);
  });

  it("calls only an older x.y.z old", () => {
    const [major, minor, patch] = LAB_VERSION.split(".").map(Number);
    expect(labOutdated(`${major}.${minor}.${patch - 1}`)).toBe(patch > 0);
    expect(labOutdated("0.9.9")).toBe(true);
    expect(labOutdated(LAB_VERSION)).toBe(false);
    expect(labOutdated(`${major}.${minor}.${patch + 1}`)).toBe(false);
    expect(labOutdated(`${major + 1}.0.0`)).toBe(false);
    expect(labOutdated("dev")).toBe(false);
    expect(labOutdated(null)).toBe(false);
  });

  it.each(["en", "zh"] as const)("a companion from an older image says so, with the command for the new one (%s)", async (lang) => {
    render(<Harness design={pi5Lidar()} lang={lang} />);
    await waitFor(() => expect(FakeSocket.all).toHaveLength(1));
    act(() => {
      FakeSocket.all[0].open();
      FakeSocket.all[0].receive({ ...hello, version: "0.9.0" });
    });
    const note = await waitFor(() => {
      const el = document.querySelector<HTMLElement>("[data-lab-outdated]");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(note.textContent).toContain("0.9.0");
    expect(note.textContent).toContain(LAB_VERSION);
    expect(within(note).getByText(COMMAND)).toBeInTheDocument();
    if (lang === "zh") expect(strayEnglish(note.querySelector("p")!.textContent ?? "", ["Vizio", "Lab"])).toEqual([]);
  });

  it("the current version raises no such note", async () => {
    render(<Harness design={pi5Lidar()} />);
    await connect();
    expect(document.querySelector("[data-lab-outdated]")).toBeNull();
  });
});
