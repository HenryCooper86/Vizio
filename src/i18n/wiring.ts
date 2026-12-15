// Text for the wiring guides (R181): one static page for each part on each
// board, worked out by "Connect it for me" and the checks at build time, and
// the index that lists them.

import type { Lang } from "./lang";

export type WiringMessages = {
  /** The header's page label, and the index's link text. */
  label: string;
  /** Under the link in the editor's Help list, and the link itself on the overview. */
  helpLine: string;
  teaser: string;
  nav: { overview: string; guide: string; parts: string; openEditor: string; all: string; otherLang: string };
  /** <title> and the meta description. */
  title(part: string, board: string): string;
  /** `passes`: the checks return nothing for the page's design. Only then may the text say they pass. */
  description(part: string, board: string, wires: number, left: number, passes: boolean, extra: string[]): string;
  heading(part: string, board: string): string;
  lead: {
    complete(part: string, board: string, wires: number): string;
    /** Complete, with the parts the plan had to add. */
    completeWith(part: string, board: string, wires: number, extra: string[]): string;
    partial(part: string, board: string, wires: number, left: number): string;
    /** Every pin has a wire, but a check still has something to say (no page is like this today). */
    unsettled(part: string, board: string, wires: number): string;
    none(part: string, board: string): string;
  };
  /** Said on every page: where the page comes from and what it is not. */
  computed: string;
  /** A part on the pin a sketch arrives on. */
  upload(board: string, pin: string): string;
  /** Before a board setting's own help text: this wiring needs it set to `option`. */
  setting(board: string, setting: string, option: string): string;
  /** The parts the wiring needs besides the two, and why. */
  needs: {
    heading(parts: number): string;
    intro: string;
    /** What each added part does here, read off its wires. */
    powers(pins: string[]): string;
    shifts(pins: string[], part: string): string;
    drives(part: string): string;
  };
  diagram: { heading: string; alt(part: string, board: string): string };
  table: {
    heading: string;
    caption(part: string, board: string): string;
    captionAll: string;
    from(part: string): string;
    to(board: string): string;
    /** The two columns when the wiring has more than the two parts. */
    fromAny: string;
    toAny: string;
    carries: string;
    type: Record<"power" | "ground" | "signal", string>;
    /** A wire that is not on the part: a supply's ground to the board's. */
    bridgeNote: string;
  };
  left: {
    heading: string;
    intro: string;
    why: string;
    fix: string;
    // The reasons a pin is left, said for a page (the card's own lines end "press the button again").
    noSupply(pin: string, board: string, volts: string | null): string;
    loadSupply(pin: string, volts: string | null): string;
    noDriver(pins: string[], board: string): string;
    /** Above the links to each motor driver's page for this board. */
    drivers(board: string): string;
    noAnalog(pin: string, board: string): string;
    noPin(pin: string, board: string): string;
    yours(pin: string): string;
  };
  optional: { heading: string };
  /** `starterHeading` and `starterNote` are for a whole program; `noStarter` follows `note`, with the reason as the program's header words it. */
  code: { heading: string; note(language: string): string; starterHeading: string; starterNote(language: string): string; noStarter(reason: string): string; language: Record<"arduino" | "micropython" | "gpiozero" | "hobot", string> };
  open: { heading: string; button: string; note: string };
  about: { heading: string; reference(part: string): string };
  /** Records that a person built the guide on real hardware (community/tested/). Said apart from "the checks pass". */
  tested: {
    /** The label of a page with records, and of one without. */
    yes: string;
    no: string;
    /** Under `no`: what that does and does not mean. */
    noNote: string;
    /** One record's line: who, when, which Vizio, what happened. */
    record(by: string, date: string, vizio: string, result: "worked" | "worked-with-changes"): string;
    changes: string;
    evidence: string;
    /** The index: the mark after a tested page's link, and how many pages are tested. */
    mark: string;
    count(tested: number, pages: number): string;
    /** The index, when no page is tested yet. */
    none: string;
  };
  more: { otherBoards(part: string): string; otherParts(board: string): string };
  disclaimer: string;
  index: {
    title: string;
    description: string;
    heading: string;
    lead(pages: number, parts: number, boards: number): string;
    /** Marks a page where some pins need something more. */
    partialMark: string;
    partialLegend: string;
  };
};

const andEn = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

const en: WiringMessages = {
  label: "Wiring guides",
  helpLine: "A page for each part on each board: the pins, a diagram and starter code.",
  teaser: "See how each part wires to each board",
  nav: { overview: "Overview", guide: "User guide", parts: "Parts reference", openEditor: "Open the editor", all: "All wiring guides", otherLang: "中文" },
  title: (part, board) => `How to wire the ${part} to the ${board} | Vizio`,
  description: (part, board, wires, left, passes, extra) =>
    passes
      ? `Pin by pin: the ${part} on the ${board}, ${wires} wires${extra.length ? ` with ${andEn(extra)}` : ""}, passed by Vizio's twelve wiring checks. With a diagram, starter code and a link that opens it in the editor.`
      : left === 0
        ? `Pin by pin: the ${part} on the ${board}, ${wires} wires, with what Vizio's wiring checks still say about it.`
        : `Pin by pin: the ${part} on the ${board}. ${wires} ${wires === 1 ? "wire goes" : "wires go"} straight to the board, and this page says what the rest ${left === 1 ? "needs" : "need"} and why.`,
  heading: (part, board) => `How to wire the ${part} to the ${board}`,
  lead: {
    complete: (part, board, wires) => `The ${part} connects straight to the ${board} with ${wires} ${wires === 1 ? "wire" : "wires"}. All twelve of Vizio's wiring checks pass on this wiring.`,
    completeWith: (part, board, wires, extra) =>
      `The ${part} connects to the ${board} with ${wires} wires and ${extra.length === 1 ? "one more part" : `${extra.length} more parts`}: ${andEn(extra)}. All twelve of Vizio's wiring checks pass on this wiring.`,
    partial: (part, board, wires, left) =>
      `${wires} of the ${part}'s wires ${wires === 1 ? "goes" : "go"} straight to the ${board}. ${left === 1 ? "One pin needs" : `${left} pins need`} something more first, and "What is left, and why" below says what.`,
    unsettled: (part, board, wires) => `The ${part} connects to the ${board} with ${wires} ${wires === 1 ? "wire" : "wires"}, but Vizio's checks still have something to say about this wiring. Open it in the editor to read it.`,
    none: (part, board) => `The ${part} has no pin that can go straight to the ${board}. "What is left, and why" below says what it needs first.`,
  },
  computed:
    "This page was worked out, not written by hand: the pins were picked by the same code that checks your own designs in Vizio, from the figures in the makers' documents for both parts. It is a starting point, not a guarantee. Check each pin against your own board before you power it.",
  setting: (board, setting, option) => `This wiring needs a switch on the ${board} set first. ${setting}: ${option}. `,
  upload: (board, pin) => `Take the wire off ${pin} while you upload a sketch, then put it back: the ${board} receives the sketch on the same pin.`,
  needs: {
    heading: (parts) => (parts === 1 ? "The other part you need, and why" : "The other parts you need, and why"),
    intro: "This is what the checks say about the two parts on their own. The wiring below fixes it.",
    powers: (pins) => `powers ${andEn(pins)}.`,
    shifts: (pins, part) => `changes the voltage of ${andEn(pins)} between the ${part} and the board.`,
    drives: (part) => `gives the ${part} the current a board pin can't.`,
  },
  diagram: { heading: "The wiring", alt: (part, board) => `Wiring diagram of the ${part} connected to the ${board}` },
  table: {
    heading: "Pin by pin",
    caption: (part, board) => `Each wire between the ${part} and the ${board}`,
    captionAll: "Every wire in the drawing, and what it joins",
    from: (part) => `${part} pin`,
    to: (board) => `Goes to (${board})`,
    fromAny: "From",
    toAny: "To",
    carries: "Carries",
    type: { power: "Power", ground: "Ground", signal: "Signal" },
    bridgeNote: "joins the two grounds",
  },
  left: {
    heading: "What is left, and why",
    intro: "These pins are not wired above, because a check would warn about the best place for them, or the board alone has nowhere for them to go.",
    why: "Why it matters:",
    fix: "What to do:",
    noSupply: (pin, board, volts) =>
      volts ? `${pin}: the ${board} has no supply pin that gives the ${volts} it takes, so it needs a battery or power supply of its own.` : `${pin}: the ${board} has no supply pin that can power it, so it needs a battery or power supply of its own.`,
    loadSupply: (pin, volts) =>
      volts ? `${pin}: this is the supply for the motors, so it needs a battery or power supply that gives ${volts}, not a board pin.` : `${pin}: this is the supply for the motors, so it needs a battery or power supply, not a board pin.`,
    noDriver: (pins, board) => `${pins.join(", ")}: a motor runs from a motor driver's outputs, never straight from a pin of the ${board}. Wire the motor to a driver, and the driver to the board.`,
    drivers: (board) => `Motor drivers on the ${board}:`,
    noAnalog: (pin, board) => `${pin}: this pin gives an analog voltage, and the ${board} has no analog input, so no pin on the board can read it.`,
    noPin: (pin, board) => `${pin}: the ${board} has no free pin that can do what this pin needs.`,
    yours: (pin) => `${pin}: where this goes depends on your design, so it is yours to wire.`,
  },
  optional: { heading: "Pins it works without" },
  code: { heading: "Pin setup code", note: (language) => `The pins above as ${language}: constants and pin modes, the same as Export → Pin setup code in the editor. It is a starting point, not a finished program.`,
    starterHeading: "Starter program",
    starterNote: (language) => `A short program in ${language} for the wiring above. It tries each part once or prints its readings, so you can see the wiring work. It was generated, and has not been run on your hardware: read it before you run it, and follow the notes at its top. The editor makes the same one under Export → Pin setup code.`,
    noStarter: (reason) => ` There is no starter program for this one: ${reason}.`,
    language: { arduino: "Arduino (C++)", micropython: "MicroPython", gpiozero: "Python with gpiozero", hobot: "Python with Hobot.GPIO" },
  },
  open: {
    heading: "Try it in the editor",
    button: "Open this wiring in the editor",
    note: "It opens read-only, and you can make your own copy to change it, add parts and run it in the console. Nothing is uploaded: the whole design is in the link.",
  },
  about: { heading: "About the two parts", reference: (part) => `Pins, figures and sources for the ${part}` },
  tested: {
    yes: "Built and tested on a real board",
    no: "Not yet tested on a real board",
    noNote: "No one has told us they built this guide. Vizio's checks above are not a test on hardware.",
    record: (by, date, vizio, result) => `${by}, ${date}, Vizio ${vizio}: ${result === "worked" ? "worked as written" : "worked, with changes"}.`,
    changes: "What they changed:",
    evidence: "Evidence:",
    mark: " (tested)",
    count: (tested, pages) => `${tested} of ${pages} pages have been built and tested on a real board by someone other than Vizio's checks.`,
    none: "No page has been tested on a real board yet.",
  },
  more: { otherBoards: (part) => `The ${part} on other boards`, otherParts: (board) => `Other parts on the ${board}` },
  disclaimer: "Vizio's checks catch common wiring mistakes. They are not a guarantee that a design is safe, so read the datasheets before you power anything.",
  index: {
    title: "Wiring guides: every part on every board | Vizio",
    description: "Pin-by-pin wiring for every part and board Vizio knows, each page worked out by the app's own wiring checks from the makers' documents.",
    heading: "Wiring guides",
    lead: (pages, parts, boards) =>
      `${pages} pages: ${parts} parts on ${boards} boards. Each one is worked out by Vizio's own checks from the makers' documents, with a diagram, a pin table and a link that opens the wiring in the editor.`,
    partialMark: "*",
    partialLegend: "* some pins have nowhere to go on this board, or need a supply Vizio doesn't know. The page says which and why.",
  },
};

const zh: WiringMessages = {
  label: "接线指南",
  helpLine: "每个元件接到每块主板各有一页：引脚、接线图和起步代码。",
  teaser: "看看每个元件怎样接到每块主板",
  nav: { overview: "概览", guide: "使用指南", parts: "元件参考", openEditor: "打开编辑器", all: "全部接线指南", otherLang: "EN" },
  title: (part, board) => `${part} 怎样连接到 ${board} | Vizio`,
  description: (part, board, wires, left, passes, extra) =>
    passes
      ? `逐个引脚说明：${part} 接在 ${board} 上，共 ${wires} 条导线${extra.length ? `，另需${extra.join("、")}` : ""}，通过 Vizio 的十二项接线检查。附接线图、引脚设置代码和可在编辑器中打开的链接。`
      : left === 0
        ? `逐个引脚说明：${part} 接在 ${board} 上，共 ${wires} 条导线，并说明 Vizio 的接线检查对它还有什么提示。`
        : `逐个引脚说明：${part} 接在 ${board} 上。${wires} 条导线可以直接连到主板，本页说明其余引脚还需要什么以及原因。`,
  heading: (part, board) => `${part} 怎样连接到 ${board}`,
  lead: {
    complete: (part, board, wires) => `${part} 可以用 ${wires} 条导线直接连到 ${board}。这样接线能通过 Vizio 的全部十二项接线检查。`,
    completeWith: (part, board, wires, extra) => `${part} 用 ${wires} 条导线连到 ${board}，还需要 ${extra.length} 个元件：${extra.join("、")}。这样接线能通过 Vizio 的全部十二项接线检查。`,
    partial: (part, board, wires, left) => `${part} 有 ${wires} 条导线可以直接连到 ${board}。还有 ${left} 个引脚需要先准备别的东西，下面的“还剩什么，为什么”会说明。`,
    unsettled: (part, board, wires) => `${part} 可以用 ${wires} 条导线连到 ${board}，但 Vizio 的检查对这样接线还有提示。在编辑器中打开它就能看到。`,
    none: (part, board) => `${part} 没有可以直接连到 ${board} 的引脚。下面的“还剩什么，为什么”说明它先需要什么。`,
  },
  computed:
    "本页是计算出来的，不是手写的：引脚由 Vizio 检查你自己设计时所用的同一套代码挑选，依据是两个元件各自厂商文档中的数据。它只是一个起点，不是保证。通电前，请对照你自己的主板核对每个引脚。",
  setting: (board, setting, option) => `这样接线要先拨好 ${board} 上的开关。${setting}：${option}。`,
  upload: (board, pin) => `上传程序时，请先拔掉 ${pin} 上的导线，上传完再接回去：${board} 也用这个引脚接收程序。`,
  needs: {
    heading: () => "还需要的元件，以及原因",
    intro: "下面是检查对只用这两个元件时的说明。再往下的接线已经解决了这些问题。",
    powers: (pins) => `给 ${pins.join("、")} 供电。`,
    shifts: (pins, part) => `在 ${part} 和主板之间转换 ${pins.join("、")} 的电压。`,
    drives: (part) => `给 ${part} 提供主板引脚给不了的电流。`,
  },
  diagram: { heading: "接线图", alt: (part, board) => `${part} 连接到 ${board} 的接线图` },
  table: {
    heading: "逐个引脚",
    caption: (part, board) => `${part} 和 ${board} 之间的每条导线`,
    captionAll: "图中的每条导线，以及它连接的两端",
    from: (part) => `${part} 的引脚`,
    to: (board) => `连接到（${board}）`,
    fromAny: "从",
    toAny: "到",
    carries: "类型",
    type: { power: "电源", ground: "GND（地）", signal: "信号" },
    bridgeNote: "把两边的 GND（地）连在一起",
  },
  left: {
    heading: "还剩什么，为什么",
    intro: "上面没有连接这些引脚，因为它们最合适的位置会触发某项检查的警告，或者只靠这块主板没有它们能连接的地方。",
    why: "为什么重要：",
    fix: "怎么办：",
    noSupply: (pin, board, volts) => (volts ? `${pin}：${board} 没有能提供 ${volts} 的电源引脚，所以它需要自己的电池或电源。` : `${pin}：${board} 没有能给它供电的电源引脚，所以它需要自己的电池或电源。`),
    loadSupply: (pin, volts) => (volts ? `${pin}：这是给电机供电的引脚，需要一个能提供 ${volts} 的电池或电源，不能接主板引脚。` : `${pin}：这是给电机供电的引脚，需要电池或电源，不能接主板引脚。`),
    noDriver: (pins, board) => `${pins.join("、")}：电机要接在电机驱动板的输出上，不能直接接 ${board} 的引脚。先把电机接到驱动板，再把驱动板接到主板。`,
    drivers: (board) => `${board} 上的电机驱动板：`,
    noAnalog: (pin, board) => `${pin}：这个引脚输出的是模拟电压，而 ${board} 没有模拟输入，所以主板上没有引脚能读取它。`,
    noPin: (pin, board) => `${pin}：${board} 上没有能满足这个引脚要求的空闲引脚。`,
    yours: (pin) => `${pin}：它接到哪里取决于你的设计，请自己连接。`,
  },
  optional: { heading: "不接也能工作的引脚" },
  code: { heading: "引脚设置代码", note: (language) => `把上面的引脚写成 ${language}：常量和引脚模式，与编辑器里“导出 → 引脚设置代码”得到的相同。它只是一个起点，不是完整的程序。`,
    starterHeading: "入门程序",
    starterNote: (language) => `按上面的接线，用 ${language} 写成的简短程序。它逐个试一试元件，或者打印读数，让你看到接线是否正常。它是自动生成的，没有在你的硬件上运行过：运行前请先读一遍，并按程序开头的说明操作。编辑器里“导出 → 引脚设置代码”也能得到同样的程序。`,
    noStarter: (reason) => `这里没有入门程序：${reason}。`,
    language: { arduino: "Arduino（C++）", micropython: "MicroPython", gpiozero: "使用 gpiozero 的 Python", hobot: "使用 Hobot.GPIO 的 Python" },
  },
  open: {
    heading: "在编辑器里试试",
    button: "在编辑器中打开这份接线",
    note: "它以只读方式打开，你可以复制一份来修改、添加元件，并在控制台里运行。不会上传任何内容：整个设计都在链接里。",
  },
  about: { heading: "关于这两个元件", reference: (part) => `${part} 的引脚、数据和来源` },
  tested: {
    yes: "已在真实主板上搭建并测试",
    no: "尚未在真实主板上测试",
    noNote: "还没有人告诉我们他们按这份指南搭过。上面 Vizio 的检查并不是在硬件上的测试。",
    record: (by, date, vizio, result) => `${by}，${date}，Vizio ${vizio}：${result === "worked" ? "按页面所述接线即可正常工作" : "可以工作，但做了改动"}。`,
    changes: "他们做的改动：",
    evidence: "凭证：",
    mark: "（已测试）",
    count: (tested, pages) => `${pages} 页中有 ${tested} 页已有人在真实主板上搭建并测试，这不同于 Vizio 自己的检查。`,
    none: "还没有任何一页在真实主板上测试过。",
  },
  more: { otherBoards: (part) => `${part} 接在其他主板上`, otherParts: (board) => `${board} 上的其他元件` },
  disclaimer: "Vizio 的检查能发现常见的接线错误，但不能保证设计一定安全，所以通电前请先阅读数据手册。",
  index: {
    title: "接线指南：每个元件接在每块主板上 | Vizio",
    description: "Vizio 认识的每个元件和每块主板的逐引脚接线说明，每一页都由应用自己的接线检查根据厂商文档计算得出。",
    heading: "接线指南",
    lead: (pages, parts, boards) => `共 ${pages} 页：${parts} 个元件，${boards} 块主板。每一页都由 Vizio 自己的检查根据厂商文档计算得出，附接线图、引脚表和可在编辑器中打开的链接。`,
    partialMark: "*",
    partialLegend: "* 有些引脚在这块主板上没有能连接的地方，或者需要 Vizio 还没有收录的电源。页面会说明是哪些以及原因。",
  },
};

export const WIRING: Record<Lang, WiringMessages> = { en, zh };
