import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { describe, expect, it } from "vitest";
import theme from "../../theme";
import ListItem from "./ListItem";

describe("ListItem", () => {
  it("shows a pointer cursor when clickable", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListItem content="Mlieko" done={false} clickable />
      </ThemeProvider>,
    );

    expect(screen.getByText("Mlieko")).toHaveStyle({ cursor: "pointer" });
  });

  it("shows the default cursor when not clickable", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListItem content="Mlieko" done={false} clickable={false} />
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
        <ListItem content={longWord} done={false} clickable={false} />
      </ThemeProvider>,
    );

    const el = screen.getByText(longWord);
    expect(el).toHaveStyle({
      overflowWrap: "break-word",
      wordBreak: "break-word",
    });
  });
});
