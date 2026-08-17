import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import IconButton from "./IconButton";
import { DeleteIcon } from "./icons";

function renderButton(props = {}) {
  const clicked = vi.fn();
  const { container } = render(
    <ThemeProvider theme={theme}>
      <IconButton
        icon={DeleteIcon}
        altName="zmazať položku katalógu"
        clicked={clicked}
        {...props}
      />
    </ThemeProvider>,
  );
  return { clicked, container };
}

describe("IconButton", () => {
  it("sets aria-label and title from altName, for screen readers and hover alike", () => {
    renderButton();
    const button = screen.getByRole("button", {
      name: "zmazať položku katalógu",
    });
    expect(button).toHaveAttribute("title", "zmazať položku katalógu");
  });

  it("calls clicked when pressed", async () => {
    const { clicked } = renderButton();
    await userEvent.click(
      screen.getByRole("button", { name: "zmazať položku katalógu" }),
    );
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("rotates the icon 90deg when open is true, matching this codebase's chevron-rotation convention", () => {
    const { container } = renderButton({ open: true });
    expect(container.querySelector("svg")).toHaveStyle({
      transform: "rotate(90deg)",
    });
  });

  it("leaves the icon unrotated when open is false or omitted", () => {
    const { container: withFalse } = renderButton({ open: false });
    expect(withFalse.querySelector("svg")).toHaveStyle({
      transform: "rotate(0deg)",
    });

    const { container: withOmitted } = renderButton();
    expect(withOmitted.querySelector("svg")).toHaveStyle({
      transform: "rotate(0deg)",
    });
  });

  it("uses the accent theme color for the icon when an accent prop is given", () => {
    const { container } = renderButton({ accent: "ink" });
    expect(container.querySelector("button")).toHaveStyle({
      color: theme.colors.ink,
    });
  });

  it("falls back to the accent color itself on hover when the theme has no dedicated hover shade for it", () => {
    const { container } = renderButton({ accent: "fresh" });
    const button = container.querySelector("button");
    const buttonClasses = button.className.split(" ");
    const css = document.querySelector("style").textContent;

    // Find which class name appears in the CSS (styled-components generates multiple class names)
    const styledClass = buttonClasses.find((cls) => css.includes(cls));
    expect(styledClass).toBeDefined();

    const hoverRuleMatch = css.match(
      new RegExp(`\\.${styledClass}:hover\\{([^}]*)\\}`),
    );
    expect(hoverRuleMatch).not.toBeNull();
    expect(hoverRuleMatch[1]).toContain(`color:${theme.colors.fresh}`);
  });

  it("uses the dedicated hover shade on hover when the theme defines one for the accent", () => {
    const { container } = renderButton({ accent: "ink" });
    const button = container.querySelector("button");
    const buttonClasses = button.className.split(" ");
    const css = document.querySelector("style").textContent;

    // Find which class name appears in the CSS (styled-components generates multiple class names)
    const styledClass = buttonClasses.find((cls) => css.includes(cls));
    expect(styledClass).toBeDefined();

    const hoverRuleMatch = css.match(
      new RegExp(`\\.${styledClass}:hover\\{([^}]*)\\}`),
    );
    expect(hoverRuleMatch).not.toBeNull();
    expect(hoverRuleMatch[1]).toContain(`color:${theme.colors.inkHover}`);
  });

  it("keeps the default muted color when no accent prop is given", () => {
    const { container } = renderButton();
    expect(container.querySelector("button")).toHaveStyle({
      color: theme.colors.textMuted,
    });
  });

  it("renders no unread-dot badge by default", () => {
    const { container } = renderButton();
    expect(container.querySelector('[data-testid="unread-dot"]')).toBeNull();
  });

  it("renders an unread-dot badge when badge is true", () => {
    const { container } = renderButton({ badge: true });
    expect(
      container.querySelector('[data-testid="unread-dot"]'),
    ).toBeInTheDocument();
  });

  it("colors the badge dot with the clay theme token", () => {
    const { container } = renderButton({ badge: true });
    expect(container.querySelector('[data-testid="unread-dot"]')).toHaveStyle({
      background: theme.colors.clay,
    });
  });
});

describe("IconButton notesDisabled visual", () => {
  it("renders no strike-through line by default", () => {
    const { container } = renderButton();
    expect(
      container.querySelector('[data-testid="notes-disabled-strike"]'),
    ).toBeNull();
  });

  it("renders a strike-through line when notesDisabled is true", () => {
    const { container } = renderButton({ notesDisabled: true });
    expect(
      container.querySelector('[data-testid="notes-disabled-strike"]'),
    ).toBeInTheDocument();
  });

  it("forces the muted icon color when notesDisabled is true, even with an accent set", () => {
    const { container } = renderButton({ notesDisabled: true, accent: "ink" });
    expect(container.querySelector("button")).toHaveStyle({
      color: theme.colors.textMuted,
    });
  });

  it("remains a clickable, non-disabled button when notesDisabled is true", async () => {
    const { clicked, container } = renderButton({ notesDisabled: true });
    const button = container.querySelector("button");
    expect(button).not.toBeDisabled();

    await userEvent.click(button);

    expect(clicked).toHaveBeenCalledTimes(1);
  });
});
