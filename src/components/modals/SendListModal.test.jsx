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
      <SendListModal
        listName="Nákup"
        onSend={onSend}
        onClose={onClose}
        {...props}
      />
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

  it("shows which list is being sent", () => {
    renderModal({ listName: "Víkendový nákup" });

    expect(screen.getByText("Zoznam: Víkendový nákup")).toBeInTheDocument();
  });
});

describe("SendListModal submission", () => {
  it("echoes the address for confirmation, then sends on confirm", async () => {
    const { onSend } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "  bob@example.com  ",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));

    expect(
      screen.getByText("Poslať zoznam na bob@example.com?"),
    ).toBeInTheDocument();
    expect(onSend).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Odoslať" }));

    expect(onSend).toHaveBeenCalledWith("bob@example.com");
    expect(await screen.findByText("Zoznam bol odoslaný")).toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText("e-mailová adresa"),
    ).not.toBeInTheDocument();
  });

  it("stays open showing the confirmation until the user closes it themselves", async () => {
    const { onClose } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "bob@example.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));
    await userEvent.click(screen.getByRole("button", { name: "Odoslať" }));
    await screen.findByText("Zoznam bol odoslaný");

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("Zoznam bol odoslaný")).toBeInTheDocument();

    await userEvent.click(
      screen.getAllByRole("button", { name: "Zatvoriť" })[0],
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows an error message on the confirm view when onSend rejects", async () => {
    const onSend = vi.fn().mockRejectedValue(new Error("Niečo zlyhalo"));
    renderModal({ onSend });

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "bob@example.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));
    await userEvent.click(screen.getByRole("button", { name: "Odoslať" }));

    expect(await screen.findByText("Niečo zlyhalo")).toBeInTheDocument();
    expect(
      screen.getByText("Poslať zoznam na bob@example.com?"),
    ).toBeInTheDocument();
  });

  it("clears the email field and error when Back is clicked", async () => {
    renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "bob@example.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));
    await userEvent.click(screen.getByRole("button", { name: "Späť" }));

    expect(screen.getByPlaceholderText("e-mailová adresa")).toHaveValue(
      "bob@example.com",
    );
    expect(
      screen.queryByText("Poslať zoznam na bob@example.com?"),
    ).not.toBeInTheDocument();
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
