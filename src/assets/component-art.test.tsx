import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ComponentArt, type ComponentArtStyle } from "./ComponentArt";
import type { ComponentAsset } from "../model/types";

const assets: ComponentAsset[] = [
  "lidar",
  "radar",
  "camera",
  "thermal",
  "mirror",
  "ivi",
  "wheel",
  "battery",
  "ecu",
  "motor",
  "ultrasonic",
  "gnss",
  "headlamp",
  "chargeport",
  "inverter",
];
const styles: ComponentArtStyle[] = ["realistic", "cad", "stylized"];

function drawing(
  asset: ComponentAsset,
  style: ComponentArtStyle = "realistic",
) {
  return renderToStaticMarkup(
    <svg>
      <ComponentArt asset={asset} color="#708FA2" style={style} />
    </svg>,
  );
}

describe("component hardware artwork", () => {
  it("gives repeated instances unique, resolvable gradient references in an SVG export", () => {
    const output = renderToStaticMarkup(
      <svg>
        {[...assets, ...assets].map((asset, index) => (
          <ComponentArt key={index} asset={asset} color="#708FA2" />
        ))}
      </svg>,
    );
    const ids = [...output.matchAll(/\bid="([^"]+)"/g)].map(
      (match) => match[1],
    );
    const refs = [...output.matchAll(/url\(#([^)]+)\)/g)].map(
      (match) => match[1],
    );
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    expect(refs.every((ref) => ids.includes(ref))).toBe(true);
  });

  it.each(assets)(
    "renders %s in all three styles, with monochrome CAD fills",
    (asset) => {
      const outputs = styles.map((style) => drawing(asset, style));
      outputs.forEach((output, index) =>
        expect(output).toContain(`data-visual-style="${styles[index]}"`),
      );
      expect(outputs[0]).toContain("url(#");
      expect(outputs[1]).not.toContain("url(#");
      const fills = [...outputs[1].matchAll(/\bfill="([^"]+)"/g)].map(
        (match) => match[1],
      );
      expect(
        fills.every((fill) => ["#F8FAFC", "#526575", "none"].includes(fill)),
      ).toBe(true);
      expect(outputs[2]).not.toContain("url(#");
    },
  );

  it("uses a separate housing and infrared lens for thermal cameras", () => {
    expect(drawing("thermal")).toMatch(/fill="url\(#[^"]+-infrared\)"/);
    expect(drawing("camera")).not.toMatch(/fill="url\(#[^"]+-infrared\)"/);
  });
});
