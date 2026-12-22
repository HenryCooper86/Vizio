import { lazy } from "react";
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { LangProvider } from "../i18n/LangProvider";
import { LOADED } from "../i18n/loaded";
import { Loaded } from "./Loaded";

describe("a piece that doesn't load", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => void vi.restoreAllMocks());

  it.each([false, true])("says so in its own place and leaves the rest of the page alone (floating: %s)", async (floating) => {
    const Piece = lazy((): Promise<{ default: () => null }> => Promise.reject(new TypeError("Failed to fetch dynamically imported module")));
    render(
      <LangProvider>
        <p>the diagram</p>
        <Loaded floating={floating}>
          <Piece />
        </Loaded>
      </LangProvider>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(LOADED.en.piece);
    expect(screen.getByRole("button", { name: LOADED.en.reload })).toBeInTheDocument();
    expect(screen.getByText("the diagram")).toBeInTheDocument();
  });
});

it("the reference pages fade in on screen only, so they print whole", () => {
  const css = readFileSync("src/guide/page.css", "utf8");
  const at = css.indexOf("@supports (animation-timeline: view())");
  expect(css.slice(css.lastIndexOf("@media", at), at)).toMatch(/^@media screen and/);
});
