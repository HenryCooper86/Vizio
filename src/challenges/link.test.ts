import { describe, expect, it } from "vitest";
import { CodedError } from "../design/errors";
import { newDesign } from "../design/schema";
import { CHALLENGE_PREFIX, MAX_PAYLOAD_CHARS, SHARE_PREFIX, classifyFragment, decodeShare, encodePayload, encodeShare } from "../share/share";
import { challengeDef } from "./defs";
import { SHARED_HINT_MAX, SHARED_TITLE_MAX } from "./memory";
import { decodeChallenge, encodeChallenge } from "./link";

const BASE = "https://vizio.test/app";
const payloadOf = (link: string) => link.slice(link.indexOf(CHALLENGE_PREFIX) + CHALLENGE_PREFIX.length);
const design = () => challengeDef("bump-button").build("en");
const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e instanceof CodedError ? e.code : "plain-error";
  }
  return "none";
};

describe("a challenge link", () => {
  it("round-trips the design, the title and the hint", async () => {
    const d = design();
    const link = await encodeChallenge({ design: d, title: "  My title ", hint: " look at the button " }, BASE);
    expect(link.startsWith(`${BASE}#f=`)).toBe(true);
    const back = await decodeChallenge(payloadOf(link));
    expect(back.design).toEqual(d);
    expect(back.title).toBe("My title");
    expect(back.hint).toBe("look at the button");
  });

  it("leaves the hint out when there is none", async () => {
    const back = await decodeChallenge(payloadOf(await encodeChallenge({ design: design(), title: "T", hint: "   " }, BASE)));
    expect(back).not.toHaveProperty("hint");
  });

  it("uses the share link's payload, compressed the same way", async () => {
    const d = newDesign("X");
    const share = (await encodeShare(d, BASE)).split(SHARE_PREFIX)[1];
    const mine = await encodePayload(JSON.stringify(d));
    expect(mine).toBe(share);
  });

  it("cuts a title and a hint to their caps, and wants a title", async () => {
    const back = await decodeChallenge(
      payloadOf(await encodeChallenge({ design: design(), title: "t".repeat(500), hint: "h".repeat(2000) }, BASE)),
    );
    expect(back.title).toHaveLength(SHARED_TITLE_MAX);
    expect(back.hint).toHaveLength(SHARED_HINT_MAX);
    await expect(encodeChallenge({ design: design(), title: "   " }, BASE)).rejects.toThrow();
  });

  it("is told apart from a design link, which is unchanged", () => {
    expect(classifyFragment("#f=abc")).toEqual({ kind: "challenge", payload: "abc" });
    expect(classifyFragment("#d=abc")).toEqual({ kind: "design", payload: "abc" });
    expect(classifyFragment("#f=")).toEqual({ kind: "none" });
    expect(classifyFragment("#c=abc")).toEqual({ kind: "legacy" });
  });

  it("refuses a payload over the cap before reading it", async () => {
    expect(await code(decodeChallenge("p." + "A".repeat(MAX_PAYLOAD_CHARS)))).toBe("link-too-long");
  });

  it("refuses an inflated payload over the cap", async () => {
    const huge = await encodePayload(JSON.stringify({ v: 1, title: "x", design: "y".repeat(2_100_000) }));
    expect(huge.length).toBeLessThan(MAX_PAYLOAD_CHARS);
    expect(await code(decodeChallenge(huge))).toBe("link-too-long");
  });

  it("is damaged, never a throw of something else, when malformed", async () => {
    const d = design();
    const good = { v: 1, design: d, title: "T" };
    const cases: string[] = [
      "",
      "x.abc",
      "z.!!!",
      "z.AAAA",
      "p.AAAA",
      await encodePayload("not json"),
      await encodePayload("[1,2]"),
      await encodePayload(JSON.stringify({ ...good, v: 2 })),
      await encodePayload(JSON.stringify({ ...good, extra: 1 })),
      await encodePayload(JSON.stringify({ ...good, title: "" })),
      await encodePayload(JSON.stringify({ ...good, title: "t".repeat(SHARED_TITLE_MAX + 1) })),
      await encodePayload(JSON.stringify({ ...good, hint: "h".repeat(SHARED_HINT_MAX + 1) })),
      await encodePayload(JSON.stringify({ ...good, hint: 4 })),
      await encodePayload(JSON.stringify({ v: 1, title: "T" })),
    ];
    for (const c of cases) expect(await code(decodeChallenge(c)), c.slice(0, 20)).toBe("link-unreadable");
  });

  it("refuses a design Vizio cannot read", async () => {
    const bad = await encodePayload(JSON.stringify({ v: 1, title: "T", design: { schema: 2, nonsense: true } }));
    const c = await code(decodeChallenge(bad));
    expect(["link-design-damaged", "plain-error"]).toContain(c);
  });

  it("refuses a tampered link: a design link is not a challenge, and a changed payload is damaged or different", async () => {
    const share = (await encodeShare(design(), BASE)).split(SHARE_PREFIX)[1];
    expect(await code(decodeChallenge(share))).toBe("link-unreadable");
    expect(await code(decodeShare(payloadOf(await encodeChallenge({ design: design(), title: "T" }, BASE))))).not.toBe("none");
    const p = payloadOf(await encodeChallenge({ design: design(), title: "T" }, BASE));
    const flipped = p.slice(0, 10) + (p[10] === "A" ? "B" : "A") + p.slice(11);
    expect(await code(decodeChallenge(flipped))).not.toBe("none");
    expect(await code(decodeChallenge(p.slice(0, p.length >> 1)))).not.toBe("none");
  });
});
