import { render, screen } from "@testing-library/react";
import App from "./App";

describe("App", () => {
  it("shows the Vizio heading", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "Vizio" })).toBeInTheDocument();
  });
});
