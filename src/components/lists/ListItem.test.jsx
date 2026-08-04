import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import ListItem from "./ListItem";

describe("ListItem", () => {
  it("calls clicked when clicked is provided", async () => {
    const clicked = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <ListItem content="Mlieko" done={false} clicked={clicked} />
      </ThemeProvider>,
    );

    await userEvent.click(screen.getByText("Mlieko"));

    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("does not attach a click handler when clicked is undefined", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListItem content="Mlieko" done={false} clicked={undefined} />
      </ThemeProvider>,
    );

    const el = screen.getByText("Mlieko");
    expect(el).not.toHaveAttribute("onclick");
    expect(el).toHaveStyle({ cursor: "default" });
  });

  it("wraps long unbreakable text instead of overflowing its row", () => {
    const longWord = "a".repeat(80);
    render(
      <ThemeProvider theme={theme}>
        <ListItem content={longWord} done={false} clicked={undefined} />
      </ThemeProvider>,
    );

    const el = screen.getByText(longWord);
    expect(el).toHaveStyle({
      overflowWrap: "break-word",
      wordBreak: "break-word",
    });
  });
});
