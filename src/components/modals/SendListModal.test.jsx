import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import SendListModal from "./SendListModal";

function renderModal(props = {}) {
  const onSend = vi.fn().mockResolvedValue();
  const onLookupInvitee = vi.fn().mockResolvedValue({
    uid: "invitee-uid",
    nickname: "bob",
    email: "bob@example.com",
  });
  const onClose = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <SendListModal
        listName="Nákup"
        onSend={onSend}
        onLookupInvitee={onLookupInvitee}
        onClose={onClose}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onSend, onLookupInvitee, onClose };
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
  it("looks up the trimmed email and shows a confirm step with the invitee's nickname and email, without sending yet", async () => {
    const { onSend, onLookupInvitee } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "  bob@example.com  ",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));

    expect(onLookupInvitee).toHaveBeenCalledWith("bob@example.com");
    expect(
      await screen.findByText("Poslať tento zoznam používateľovi bob?"),
    ).toBeInTheDocument();
    expect(screen.getByText("bob@example.com")).toBeInTheDocument();
    expect(onSend).not.toHaveBeenCalled();
  });

  it("calls onSend with the resolved email and shows a success confirmation only after the confirm step", async () => {
    const { onSend } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "  bob@example.com  ",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Poslať" }),
    );

    expect(onSend).toHaveBeenCalledWith("bob@example.com");
    expect(await screen.findByText("Zoznam bol odoslaný")).toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText("e-mailová adresa"),
    ).not.toBeInTheDocument();
  });

  it("returns to the form with the email preserved when Back is clicked, without sending", async () => {
    const { onSend } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "bob@example.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));
    await userEvent.click(await screen.findByRole("button", { name: "Späť" }));

    expect(screen.getByPlaceholderText("e-mailová adresa")).toHaveValue(
      "bob@example.com",
    );
    expect(onSend).not.toHaveBeenCalled();
  });

  it("stays open showing the confirmation until the user closes it themselves", async () => {
    const { onClose } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "bob@example.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Poslať" }),
    );
    await screen.findByText("Zoznam bol odoslaný");

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("Zoznam bol odoslaný")).toBeInTheDocument();

    await userEvent.click(
      screen.getAllByRole("button", { name: "Zatvoriť" })[0],
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows an inline error and no confirm step when the lookup fails", async () => {
    const onLookupInvitee = vi
      .fn()
      .mockRejectedValue(new Error("Používateľ neexistuje"));
    const { onSend } = renderModal({ onLookupInvitee });

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "ghost@example.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));

    expect(
      await screen.findByText("Používateľ neexistuje"),
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e-mailová adresa")).toHaveValue(
      "ghost@example.com",
    );
    expect(onSend).not.toHaveBeenCalled();
  });

  it("shows an error message and keeps the email when the send write itself rejects", async () => {
    const onSend = vi.fn().mockRejectedValue(new Error("Niečo zlyhalo"));
    renderModal({ onSend });

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "bob@example.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Poslať" }),
    );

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
