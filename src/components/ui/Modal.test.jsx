import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import Modal from "./Modal";

function renderModal(props = {}) {
  const onClose = vi.fn();
  const { container } = render(
    <ThemeProvider theme={theme}>
      <Modal onClose={onClose} {...props}>
        <p>obsah</p>
      </Modal>
    </ThemeProvider>,
  );
  return { onClose, container };
}

describe("Modal", () => {
  it("renders an always-visible close (X) button labeled Zatvoriť", () => {
    renderModal();
    expect(
      screen.getByRole("button", { name: "Zatvoriť" }),
    ).toBeInTheDocument();
  });

  it("calls onClose when the X button is clicked", async () => {
    const { onClose } = renderModal();
    await userEvent.click(screen.getByRole("button", { name: "Zatvoriť" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders footer content after the modal content when footer is provided", () => {
    const { container } = renderModal({ footer: <span>päta</span> });
    const contentIndex = container.innerHTML.indexOf("obsah");
    const footerIndex = container.innerHTML.indexOf("päta");
    expect(contentIndex).toBeGreaterThan(-1);
    expect(footerIndex).toBeGreaterThan(contentIndex);
  });

  it("renders no extra footer region when the footer prop is omitted", () => {
    const { container } = renderModal();
    expect(container.querySelectorAll("button")).toHaveLength(1);
  });

  it("renders the X button regardless of whether footer is provided", () => {
    renderModal({ footer: <span>päta</span> });
    expect(
      screen.getByRole("button", { name: "Zatvoriť" }),
    ).toBeInTheDocument();
  });
});
