import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import SendListModal from "./SendListModal";

function renderModal(props = {}) {
  const onSend = vi.fn().mockResolvedValue();
  const onClose = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <SendListModal onSend={onSend} onClose={onClose} {...props} />
    </ThemeProvider>,
  );
  return { onSend, onClose };
}

describe("SendListModal translated labels", () => {
  it("shows the translated title, email placeholder, send, and close labels", () => {
    renderModal();

    expect(
      screen.getByRole("heading", { name: "Poslať zoznam" }),
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e-mailová adresa")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Poslať" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Zatvoriť" })).toHaveLength(2);
  });
});

describe("SendListModal submission", () => {
  it("calls onSend with the trimmed email and clears the input on success", async () => {
    const { onSend } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "  bob@example.com  ",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));

    expect(onSend).toHaveBeenCalledWith("bob@example.com");
    expect(screen.getByPlaceholderText("e-mailová adresa")).toHaveValue("");
  });

  it("shows an error message and keeps the email when onSend rejects", async () => {
    const onSend = vi.fn().mockRejectedValue(new Error("Niečo zlyhalo"));
    renderModal({ onSend });

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "bob@example.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));

    expect(await screen.findByText("Niečo zlyhalo")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e-mailová adresa")).toHaveValue(
      "bob@example.com",
    );
  });
});

describe("SendListModal close affordance", () => {
  it("calls onClose when the new X button is clicked (distinct from the footer Close button)", async () => {
    const { onClose } = renderModal();

    const closeButtons = screen.getAllByRole("button", { name: "Zatvoriť" });
    expect(closeButtons).toHaveLength(2);

    await userEvent.click(closeButtons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
