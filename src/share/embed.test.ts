import { describe, expect, it } from "vitest";
import { EXAMPLES } from "../examples";
import { embedCode, embedUrl } from "./embed";
import { classifyFragment, decodeShare, encodeShare } from "./share";

describe("the embed view's address", () => {
  it("is embed.html beside the editor, with the share link's own fragment", async () => {
    const car = EXAMPLES.find((e) => e.id === "obstacle-car")!.build("en");
    const link = await encodeShare(car, "https://vizio.test/app");
    const embed = new URL(embedUrl(link));
    expect(embed.origin + embed.pathname).toBe("https://vizio.test/embed.html");
    expect(embed.hash).toBe(new URL(link).hash);
    const fragment = classifyFragment(embed.hash);
    expect(fragment.kind).toBe("design");
    if (fragment.kind === "design") expect((await decodeShare(fragment.payload)).parts).toHaveLength(car.parts.length);
  });

  it("works from the dev server's root as well", () => {
    expect(embedUrl("http://127.0.0.1:5173/#d=p.abc")).toBe("http://127.0.0.1:5173/embed.html#d=p.abc");
  });

  it("refuses an address that is not a share link", () => {
    expect(() => embedUrl("https://vizio.test/app")).toThrow();
    expect(() => embedUrl("https://vizio.test/app#c=old")).toThrow();
  });
});

describe("the embed code", () => {
  it("is one iframe, lazy, titled with the design's name", () => {
    const code = embedCode("https://vizio.test/app#d=p.abc", "Obstacle-avoiding car");
    expect(code).toMatch(/^<iframe src="https:\/\/vizio\.test\/embed\.html#d=p\.abc" title="Obstacle-avoiding car" [^<>]*loading="lazy"><\/iframe>$/);
  });

  it("cannot be broken out of by a design's name", () => {
    const code = embedCode("https://vizio.test/app#d=p.abc", `"><script>alert(1)</script> & co`);
    expect(code).not.toMatch(/<script/);
    expect(code).toContain("title=\"&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt; &amp; co\"");
    expect(code.match(/<iframe/g)).toHaveLength(1);
  });
});
