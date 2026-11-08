import { describe, expect, it } from "vitest";
import { UI } from "./ui";

describe("Chinese cable messages follow the spacing rule", () => {
  const d = UI.zh.diagram;
  const c = UI.zh.card;
  it("cableAdded and cable", () => {
    expect(d.cableAdded("备用摄像头 摄像头连接器", "RDK X5 CAM2")).toBe(
      "已添加线缆：从备用摄像头 摄像头连接器到 RDK X5 CAM2。",
    );
    expect(d.cableAdded("Pi 5 USB-C", "X5 USB-C")).toContain("从 Pi 5 USB-C 到 X5 USB-C");
    expect(d.cable("备用摄像头 摄像头连接器", "RDK X5 CAM2")).toBe("线缆：从备用摄像头 摄像头连接器到 RDK X5 CAM2");
    expect(d.cable("Pi 5 USB-C", "X5 USB-C")).toBe("线缆：从 Pi 5 USB-C 到 X5 USB-C");
  });
  it("toText, toName, pluggedInto", () => {
    expect(c.toText("RDK X5 CAM2")).toBe("到 RDK X5 CAM2");
    expect(c.toText("摄像头")).toBe("到摄像头");
    expect(c.toName("RDK X5 CAM2")).toBe("到 RDK X5 CAM2");
    expect(c.toName("摄像头")).toBe("到摄像头");
    expect(c.pluggedInto("USB-C")).toBe("已连接到 USB-C");
    expect(c.pluggedInto("电源接口")).toBe("已连接到电源接口");
  });
});
