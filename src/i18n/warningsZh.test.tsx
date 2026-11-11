// The app shows warnings in its language: in Chinese, the tutorial's step 5
// quotes the live GND to-do in Chinese, in the warnings list and on the
// tutorial card, with "GND" and the part name passed through.

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import App from "../App";
import { builder } from "../checks/testing";
import { saveDesign, setLastOpened } from "../storage/store";
import { writeTutorial } from "../tutorial/memory";
import { LangProvider } from "./LangProvider";
import { TUTORIAL_NAME } from "./names";

beforeEach(() => localStorage.clear());

const noHash = { getHash: () => "", clearHash: () => {} };
const SENSOR = "HC-SR04 ultrasonic sensor";
const WHAT = `${SENSOR} 还需要连接：GND。`;
const FIX = "把 GND 连接到 GND 引脚。";

/** The tutorial's design at step 5: VCC, Trig and Echo wired, GND not yet. */
function seedStepFive() {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const hc = b.add("hc-sr04");
  b.wire([hc, "vcc"], [uno, "5v"]);
  b.wire([hc, "trig"], [uno, "d9"]);
  b.wire([hc, "echo"], [uno, "d10"]);
  const d = { ...b.design, name: TUTORIAL_NAME.zh };
  saveDesign(d);
  setLastOpened(d.id);
  writeTutorial({ answer: "started", running: d.id });
  return d;
}

describe("warnings in Chinese in the app", () => {
  it("the tutorial at step 5 shows the Chinese GND warning in the list and on the card", async () => {
    seedStepFive();
    render(
      <LangProvider initial="zh">
        <App {...noHash} />
      </LangProvider>,
    );
    const card = screen.getByRole("region", { name: "教程" });
    expect(card).toHaveTextContent("第 5 步，共 6 步");
    expect(card).toHaveTextContent(WHAT);
    expect(card).toHaveTextContent(FIX);
    expect(card).not.toHaveTextContent("still needs");

    await userEvent.click(screen.getByRole("button", { name: "1 项待完成" }));
    const list = screen.getByRole("region", { name: "警告" });
    expect(within(list).getByText(WHAT)).toBeInTheDocument();
    expect(list).toHaveTextContent(`${SENSOR} 要等这个引脚连接好后才能工作。`);
    expect(list).toHaveTextContent(`解决方法：${FIX}`);
  });

  it("switching language re-renders the open warnings at once", async () => {
    seedStepFive();
    render(
      <LangProvider initial="zh">
        <App {...noHash} />
      </LangProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "1 项待完成" }));
    expect(screen.getByRole("region", { name: "警告" })).toHaveTextContent(WHAT);
    const group = screen.getByRole("banner"); // the one language button is named for the language it switches to
    await userEvent.click(within(group).getByRole("button", { name: "EN" }));
    expect(screen.getByRole("region", { name: "Warnings" })).toHaveTextContent(`${SENSOR} still needs: GND.`);
    await userEvent.click(within(group).getByRole("button", { name: "中文" }));
    expect(screen.getByRole("region", { name: "警告" })).toHaveTextContent(WHAT);
  });

  it("in English the same design keeps today's English warning", async () => {
    seedStepFive();
    render(
      <LangProvider initial="en">
        <App {...noHash} />
      </LangProvider>,
    );
    expect(screen.getByRole("region", { name: "Tutorial" })).toHaveTextContent(
      `${SENSOR} still needs: GND. Wire GND to a GND pin.`,
    );
  });
});
