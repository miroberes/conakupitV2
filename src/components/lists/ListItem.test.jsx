import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { describe, expect, it } from "vitest";
import theme from "../../theme";
import ListItem from "./ListItem";

describe("ListItem", () => {
  it("renders the item text", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListItem content="Mlieko" done={false} />
      </ThemeProvider>,
    );

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("shows a strikethrough when done", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListItem content="Mlieko" done />
      </ThemeProvider>,
    );

    expect(screen.getByText("Mlieko")).toHaveStyle({
      textDecoration: "line-through",
    });
  });

  it("wraps long unbreakable text instead of overflowing its row", () => {
    const longWord = "a".repeat(80);
    render(
      <ThemeProvider theme={theme}>
        <ListItem content={longWord} done={false} />
      </ThemeProvider>,
    );

    const el = screen.getByText(longWord);
    expect(el).toHaveStyle({
      overflowWrap: "break-word",
      wordBreak: "break-word",
    });
  });
});
