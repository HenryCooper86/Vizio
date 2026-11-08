// Every catalog part's descriptive text has Chinese, with nothing extra, no
// stray English and the same figures as the English.

import { describe, expect, it } from "vitest";
import { CATALOG } from "../parts/catalog";
import { defaultSettings, resolvePins, type Category, type PartDef, type SettingValues } from "../parts/types";
import { CATEGORY_ORDER } from "../ui/Library";
import { CATEGORIES_ZH, PARTS_ZH } from "./parts.zh";
import { CABLE_TYPES, PORT_TYPE_LABEL, type PortType } from "../parts/ports";
import { cableTypeName, categoryLabel, partText, portTypeLabel } from "./partText";
import { PART_TEXT_NAMES, strayEnglish } from "./testing";

const noEnglish = (where: string, text: string) => expect(strayEnglish(text, PART_TEXT_NAMES), where).toEqual([]);

/** The pin settings worth checking: the defaults and each single setting changed. */
function variants(part: PartDef): SettingValues[] {
  const base = defaultSettings(part);
  const out: SettingValues[] = [base];
  for (const s of part.settings ?? []) {
    if (s.type === "boolean") out.push({ ...base, [s.id]: !s.default });
    else if (s.type === "choice") for (const o of s.options) out.push({ ...base, [s.id]: o.value });
    else out.push({ ...base, [s.id]: s.min }, { ...base, [s.id]: s.max });
  }
  return out;
}

/** Each pin id with a todoFix in any setting, and that text. */
function todoFixes(part: PartDef): Map<string, string> {
  const out = new Map<string, string>();
  for (const v of variants(part)) for (const pin of resolvePins(part, v)) if (pin.todoFix) out.set(pin.id, pin.todoFix);
  return out;
}

const keys = (o: object | undefined) => Object.keys(o ?? {}).sort();
/** The figures in a text (digits with their decimal and thousands marks), sorted. */
const figures = (s: string) => (s.match(/\d+(?:[.,]\d+)*/g) ?? []).sort();

/** [where, English, Chinese] for every piece of a part's text. */
function pairs(part: PartDef): [string, string, string][] {
  const zh = partText("zh", part.id);
  const out: [string, string, string][] = [[`${part.id} description`, part.description, zh.description]];
  for (const s of part.settings ?? []) {
    out.push([`${part.id} ${s.id} label`, s.label, zh.setting(s.id).label]);
    out.push([`${part.id} ${s.id} help`, s.help, zh.setting(s.id).help ?? ""]);
    if (s.type === "choice")
      for (const o of s.options) out.push([`${part.id} ${s.id}=${o.value}`, o.label, zh.option(s.id, o.value)]);
  }
  for (const p of part.ports ?? []) {
    out.push([`${part.id} port ${p.id}`, p.label, zh.port(p.id)]);
    if (p.socketNoun) {
      out.push([`${part.id} port ${p.id} kind`, p.socketNoun.kind, zh.socketNoun(p.id)?.kind ?? ""]);
      out.push([`${part.id} port ${p.id} takes`, p.socketNoun.takes, zh.socketNoun(p.id)?.takes ?? ""]);
    }
  }
  for (const [pin, text] of todoFixes(part)) out.push([`${part.id} todoFix ${pin}`, text, zh.todoFix(pin) ?? ""]);
  for (const [pin, name] of Object.entries(part.tieNames ?? {}))
    out.push([`${part.id} tie ${pin}`, name, zh.tieName(pin) ?? ""]);
  return out;
}

describe("Chinese part text coverage", () => {
  it("has one entry per catalog part and no unknown ids", () => {
    expect(keys(PARTS_ZH)).toEqual(CATALOG.map((p) => p.id).sort());
  });

  it.each(CATALOG.map((p) => [p.id, p] as const))("%s: every field and no extra ids", (_, part) => {
    const zh = PARTS_ZH[part.id];
    expect(zh.description.trim()).not.toBe("");
    expect(keys(zh.settings)).toEqual((part.settings ?? []).map((s) => s.id).sort());
    for (const s of part.settings ?? []) {
      const z = zh.settings![s.id];
      expect(z.label.trim(), s.id).not.toBe("");
      if (s.help) expect(z.help?.trim(), s.id).toBeTruthy();
      if (s.type === "choice") expect(keys(z.options), s.id).toEqual(s.options.map((o) => o.value).sort());
      else expect(z.options, s.id).toBeUndefined();
    }
    expect(keys(zh.ports)).toEqual((part.ports ?? []).map((p) => p.id).sort());
    expect(keys(zh.socketNouns)).toEqual((part.ports ?? []).filter((p) => p.socketNoun).map((p) => p.id).sort());
    expect(keys(zh.todoFix)).toEqual([...todoFixes(part).keys()].sort());
    expect(keys(zh.tieNames)).toEqual(keys(part.tieNames));
  });

  it("names every category, in the library's order, and nothing else", () => {
    expect(keys(CATEGORIES_ZH)).toEqual([...CATEGORY_ORDER].sort());
    for (const c of CATEGORY_ORDER) expect(categoryLabel("zh", c)).not.toBe(c);
  });
});

describe("Chinese part text wording", () => {
  it.each(CATALOG.map((p) => [p.id, p] as const))("%s: no stray English", (_, part) => {
    for (const [where, , zh] of pairs(part)) noEnglish(where, zh);
  });

  it.each(CATALOG.map((p) => [p.id, p] as const))("%s: the same figures as the English", (_, part) => {
    for (const [where, en, zh] of pairs(part)) expect(figures(zh), where).toEqual(figures(en));
  });

  it("keeps the {pins} slot in every todoFix", () => {
    for (const part of CATALOG)
      for (const [pin, text] of todoFixes(part))
        expect(partText("zh", part.id).todoFix(pin)?.includes("{pins}")).toBe(text.includes("{pins}"));
  });

  it("category names are Chinese", () => {
    for (const c of CATEGORY_ORDER) noEnglish(c, categoryLabel("zh", c));
  });

  it("final review wording: daisy-chain, camera, carrier board, own supply", () => {
    const d = (id: string) => partText("zh", id).description;
    // Bus servos share one bus: 级联（菊花链）, not 串联 (in series).
    expect(d("sts3215")).toContain("可以把多个舵机级联（菊花链）起来");
    expect(d("sts3215")).not.toContain("串联");
    expect(d("realsense-d457")).toContain("深度摄像头");
    expect(d("realsense-d457")).not.toContain("相机");
    expect(d("realsense-d457")).toContain(
      "D-Robotics 列出它可用于 RDK S100 Camera Expansion Board 的 GMSL 接口",
    );
    expect(d("rdk-x3-module")).toContain("含载板");
    expect(d("rdk-x3-module")).not.toContain("加载板");
    for (const id of ["rdk-x3-module", "rdk-s100"])
      expect(partText("zh", id).setting("supply").label).toBe("由独立电源供电");
  });
});

describe("partText", () => {
  it("in English reads the part data as it is", () => {
    for (const part of CATALOG) {
      const en = partText("en", part.id);
      expect(en.description).toBe(part.description);
      for (const s of part.settings ?? []) {
        expect(en.setting(s.id)).toEqual({ label: s.label, help: s.help });
        if (s.type === "choice") for (const o of s.options) expect(en.option(s.id, o.value)).toBe(o.label);
      }
      for (const p of part.ports ?? []) {
        expect(en.port(p.id)).toBe(p.label);
        expect(en.socketNoun(p.id)).toEqual(p.socketNoun);
      }
      for (const [pin, text] of todoFixes(part)) expect(en.todoFix(pin)).toBe(text);
      for (const [pin, name] of Object.entries(part.tieNames ?? {})) expect(en.tieName(pin)).toBe(name);
    }
  });

  it("in Chinese gives the Chinese entry", () => {
    const zh = partText("zh", "rdk-s100-camera-board");
    expect(zh.description).toBe(PARTS_ZH["rdk-s100-camera-board"].description);
    expect(zh.port("gmsl1")).toBe("GMSL 1");
    expect(zh.port("jack")).toBe(PARTS_ZH["rdk-s100-camera-board"].ports!.jack);
    expect(zh.socketNoun("gmsl1")).toEqual({ kind: "GMSL", takes: "摄像头" });
    expect(zh.socketNoun("jack")).toBeUndefined();
  });

  it("falls back to the English for a part with no Chinese, and to the ids for unknown ones", () => {
    const en = partText("zh", "no-such-part");
    expect(en.description).toBe("");
    expect(en.port("x")).toBe("x");
    expect(en.option("s", "v")).toBe("v");
    expect(en.setting("s")).toEqual({ label: "s" });
    expect(en.todoFix("p")).toBeUndefined();
  });

  it("categoryLabel in English is the category id", () => {
    for (const c of CATEGORY_ORDER) expect(categoryLabel("en", c as Category)).toBe(c);
  });
});

describe("portTypeLabel", () => {
  const types = Object.keys(PORT_TYPE_LABEL) as PortType[];

  it("in English is PORT_TYPE_LABEL exactly", () => {
    for (const t of types) expect(portTypeLabel("en", t), t).toBe(PORT_TYPE_LABEL[t]);
  });

  it("every port type has a Chinese label with no stray English and the same figures", () => {
    for (const t of types) {
      const zh = portTypeLabel("zh", t);
      expect(zh, t).not.toBe(PORT_TYPE_LABEL[t]);
      noEnglish(`${t} port type`, zh);
      expect(figures(zh), t).toEqual(figures(PORT_TYPE_LABEL[t]));
    }
  });

  it("follows the glossary: 接口 for a socket or connector", () => {
    expect(portTypeLabel("zh", "usb-c")).toBe("USB-C 接口");
    expect(portTypeLabel("zh", "csi-15")).toBe("15 针 CSI 摄像头接口");
    expect(portTypeLabel("zh", "fakra-c")).toBe("FAKRA 接口（C 型，蓝色）");
    expect(portTypeLabel("zh", "dc-6025")).toBe("6.0 × 2.5 mm DC 圆孔插座");
  });
});

describe("接口 for a socket, 连接器 for a cable end", () => {
  // Every use of 连接器 in Chinese part text is the plug on a cable or ribbon
  // end, or on a module's attached lead. Anything else is a socket: 接口.
  const ALLOWED_IN_TEXT = ["FAKRA（C 型）连接器", "ZH1.5 连接器"];
  const ALLOWED_PORT_LABELS = ["摄像头连接器"]; // the camera modules' attached ribbon

  it("uses 连接器 only for cable-end plugs", () => {
    const strip = (t: string, ok: string[]) => ok.reduce((acc, a) => acc.split(a).join(""), t);
    for (const [id, z] of Object.entries(PARTS_ZH)) {
      const texts: string[] = [z.description];
      for (const s of Object.values(z.settings ?? {})) {
        texts.push(s.label, s.help, ...Object.values(s.options ?? {}));
      }
      texts.push(...Object.values(z.todoFix ?? {}), ...Object.values(z.tieNames ?? {}));
      for (const n of Object.values(z.socketNouns ?? {})) texts.push(n.kind, n.takes);
      for (const t of texts) expect(strip(t, ALLOWED_IN_TEXT), id).not.toContain("连接器");
      for (const [pid, label] of Object.entries(z.ports ?? {}))
        expect(strip(label, ALLOWED_PORT_LABELS), `${id}.${pid}`).not.toContain("连接器");
    }
    for (const t of Object.keys(PORT_TYPE_LABEL) as PortType[]) expect(portTypeLabel("zh", t), t).not.toContain("连接器");
    for (const c of CABLE_TYPES) expect(cableTypeName("zh", c.id), c.id).not.toContain("连接器");
  });

  it("keeps 摄像头连接器 only on camera modules with an attached ribbon", () => {
    const withIt = Object.entries(PARTS_ZH)
      .filter(([, z]) => Object.values(z.ports ?? {}).some((l) => l.includes("连接器")))
      .map(([id]) => id);
    for (const id of withIt) expect(PARTS_ZH[id].ports!.cam, id).toBe("摄像头连接器");
    expect(PARTS_ZH["rdk-s100"].ports!.j25).toBe("摄像头接口（J25）");
    expect(PARTS_ZH["rdk-s100-camera-board"].ports!.j25).toBe("S100 接口（J2000）");
  });
});
