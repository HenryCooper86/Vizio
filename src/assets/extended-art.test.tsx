import { renderToStaticMarkup } from "react-dom/server";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ComponentArt, type ComponentArtStyle } from "./ComponentArt";
import type { ComponentAsset } from "../model/types";

const assets = [
  "motorcyclehelmet",
  "bicyclehelmet",
  "openfacehelmet",
  "compactlidar",
  "compactradar",
  "microcamera",
  "stereocamera",
  "tof",
  "thermalcompact",
  "imu",
  "flightcontroller",
  "compactgnss",
  "compactbattery",
  "rdkx5",
  "rdkx5module",
  "rdkx5carrier",
  "rdkx3",
  "rdkx3module",
  "rdks100",
  "rdks100p",
  "rdkx5camera",
  "rdkstereo",
  "rdkgs130w",
  "rdkgs130wi",
  "rdkimu",
  "rdkpoe",
  "rdkx5case",
  "rdkpower",
  "rdkx3camera4",
  "rdkx3camera8",
  "rdkcameraadapter",
  "rdkx3case",
  "rdkcameraexpansion",
  "rdkmcuexpansion",
  "rdks100case",
  "rdkgmslcamera",
  "rdkmipicamera",
  "imx219",
  "imx477",
  "ov5647",
] as ComponentAsset[];
const styles: ComponentArtStyle[] = ["realistic", "cad", "stylized"];

function drawing(
  asset: ComponentAsset,
  style: ComponentArtStyle = "realistic",
) {
  return renderToStaticMarkup(
    <svg>
      <ComponentArt asset={asset} color="#ed274c" style={style} />
    </svg>,
  );
}

describe("extended hardware artwork", () => {
  it.each(assets)(
    "renders visible %s hardware in all three styles",
    (asset) => {
      const outputs = styles.map((style) => drawing(asset, style));
      outputs.forEach((output, index) => {
        const doc = new DOMParser().parseFromString(output, "image/svg+xml");
        expect(doc.querySelector("parsererror")).toBeNull();
        expect(
          doc.querySelectorAll("path, rect, circle, ellipse, polygon").length,
        ).toBeGreaterThan(8);
        expect(output).toContain(`data-visual-style="${styles[index]}"`);
      });
      expect(outputs[0]).toContain("url(#");
      expect(outputs[1]).not.toContain("url(#");
      const fills = [...outputs[1].matchAll(/\bfill="([^"]+)"/g)].map(
        (match) => match[1],
      );
      expect(
        fills.every((fill) =>
          ["#F8FAFC", "#526575", "#334B60", "none"].includes(fill),
        ),
      ).toBe(true);
      expect(outputs[2]).not.toContain("url(#");
      expect(outputs[2]).toContain('fill="#ed274c"');
    },
  );

  it("keeps gradients unique and resolvable across repeated new hardware instances", () => {
    const output = renderToStaticMarkup(
      <svg>
        {[...assets, ...assets].map((asset, i) => (
          <ComponentArt key={i} asset={asset} color="#ed274c" />
        ))}
      </svg>,
    );
    const doc = new DOMParser().parseFromString(output, "image/svg+xml");
    const ids = [...doc.querySelectorAll("[id]")].map((node) => node.id);
    const refs = [...output.matchAll(/url\(#([^)]+)\)/g)].map(
      (match) => match[1],
    );
    expect(new Set(ids).size).toBe(ids.length);
    expect(refs.length).toBeGreaterThan(assets.length * 2);
    expect(refs.every((ref) => doc.getElementById(ref))).toBe(true);
  });

  it("gives each helmet a distinct silhouette and boards recognizable chip labels", () => {
    const helmetPaths = assets.slice(0, 3).map((asset) => {
      const doc = new DOMParser().parseFromString(
        drawing(asset),
        "image/svg+xml",
      );
      return [...doc.querySelectorAll("path")]
        .map((path) => path.getAttribute("d"))
        .join("|");
    });
    expect(new Set(helmetPaths).size).toBe(3);
    expect(drawing("rdkx5" as ComponentAsset)).toContain(">X5</text>");
    expect(drawing("rdkx3" as ComponentAsset)).toContain(">X3</text>");
    expect(drawing("rdks100" as ComponentAsset)).toContain(">S100</text>");
  });

  it("can switch between legacy and extended assets without changing hook order", () => {
    const view = render(
      <svg>
        <ComponentArt asset="camera" color="#ed274c" />
      </svg>,
    );
    view.rerender(
      <svg>
        <ComponentArt asset={assets[0]} color="#ed274c" />
      </svg>,
    );
    expect(view.container.querySelectorAll("path").length).toBeGreaterThan(5);
    view.rerender(
      <svg>
        <ComponentArt asset="camera" color="#ed274c" />
      </svg>,
    );
    expect(view.container.querySelectorAll("circle").length).toBeGreaterThan(0);
  });

  it("identifies the GS130WI inertial module and the RS800W camera", () => {
    expect(drawing("rdkgs130wi")).toContain(">IMU</text>");
    expect(drawing("rdkgs130w")).not.toContain(">IMU</text>");
    expect(drawing("rdkx5camera")).toContain(">RS800W</text>");
  });
});
