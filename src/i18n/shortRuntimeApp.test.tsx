// The short-runtime note shows in the app's warning list in Chinese, with the
// same minutes as the Power tab's block (rule 10).

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import App from "../App";
import { shortLipo } from "./checks/fixtures";
import { powerBudget } from "../tables/powerBudget";
import { saveDesign, setLastOpened } from "../storage/store";
import { LangProvider } from "./LangProvider";

beforeEach(() => localStorage.clear());

const noHash = { getHash: () => "", clearHash: () => {} };

describe("short-runtime in the app, in Chinese", () => {
  it("the warning list shows the Chinese note with the block's minutes", async () => {
    const d = shortLipo(250)();
    const minutes = powerBudget(d, "zh")[0].runtimeMin;
    expect(minutes).toBe(25);
    saveDesign(d);
    setLastOpened(d.id);
    render(
      <LangProvider initial="zh">
        <App {...noHash} />
      </LangProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: /项待完成/ }));
    const list = screen.getByRole("region", { name: "警告" });
    expect(list).toHaveTextContent(`按典型电流使用，大约能用 ${minutes} 分钟。`);
    expect(list).toHaveTextContent("请在它的设置里改一下容量");
    expect(list).not.toHaveTextContent("lasts about");
  });
});
