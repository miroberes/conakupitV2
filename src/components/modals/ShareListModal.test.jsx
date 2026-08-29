import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import { fetchNicknames } from "../../services/auth";
import ShareListModal from "./ShareListModal";

vi.mock("../../services/auth", () => ({
  fetchNicknames: vi.fn().mockResolvedValue({}),
}));

function renderModal(props = {}) {
  const onShare = vi.fn().mockResolvedValue();
  const onLookupInvitee = vi.fn().mockResolvedValue({
    uid: "invitee-uid",
    nickname: "bob",
    email: "bob@example.com",
  });
  const onRemoveShare = vi.fn();
  const onClose = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <ShareListModal
        listId="list-1"
        listData={{ sharedWith: {} }}
        ownerId="owner-uid"
        onShare={onShare}
        onLookupInvitee={onLookupInvitee}
        onRemoveShare={onRemoveShare}
        onClose={onClose}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onShare, onLookupInvitee, onRemoveShare, onClose };
}

describe("ShareListModal translated labels", () => {
  it("shows the translated title, email placeholder, invite, and close labels", () => {
    renderModal();

    expect(screen.getByText("Zdieľať zoznam")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e-mailová adresa")).toBeInTheDocument();
    expect(screen.getByText("Pozvať")).toBeInTheDocument();
    expect(screen.getByText("Zatvoriť")).toBeInTheDocument();
  });

  it("shows the translated 'shared with' label, the member's live nickname, and remove button for a member", async () => {
    fetchNicknames.mockResolvedValue({ "member-uid": "bob" });
    renderModal({
      listData: { sharedWith: { "member-uid": true } },
    });

    expect(screen.getByText("Zdieľané s:")).toBeInTheDocument();
    expect(await screen.findByText("bob")).toBeInTheDocument();
    expect(screen.getByText("Odobrať")).toBeInTheDocument();
  });
});

describe("ShareListModal invite submission", () => {
  it("looks up the trimmed email and shows a confirm step with the invitee's nickname and email, without sharing yet", async () => {
    const { onShare, onLookupInvitee } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "  bob@example.com  ",
    );
    await userEvent.click(screen.getByText("Pozvať"));

    expect(onLookupInvitee).toHaveBeenCalledWith("bob@example.com");
    expect(
      await screen.findByText("Zdieľať tento zoznam s používateľom bob?"),
    ).toBeInTheDocument();
    expect(screen.getByText("bob@example.com")).toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText("e-mailová adresa"),
    ).not.toBeInTheDocument();
    expect(onShare).not.toHaveBeenCalled();
  });

  it("calls onShare with the resolved email and clears the input only after the confirm step", async () => {
    const { onShare } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "bob@example.com",
    );
    await userEvent.click(screen.getByText("Pozvať"));
    await userEvent.click(
      await screen.findByRole("button", { name: "Zdieľať" }),
    );

    expect(onShare).toHaveBeenCalledWith("list-1", "bob@example.com");
    expect(screen.getByPlaceholderText("e-mailová adresa")).toHaveValue("");
  });

  it("returns to the form with the email preserved when Back is clicked, without sharing", async () => {
    const { onShare } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "bob@example.com",
    );
    await userEvent.click(screen.getByText("Pozvať"));
    await userEvent.click(await screen.findByRole("button", { name: "Späť" }));

    expect(screen.getByPlaceholderText("e-mailová adresa")).toHaveValue(
      "bob@example.com",
    );
    expect(onShare).not.toHaveBeenCalled();
  });

  it("shows an inline error and no confirm step when the lookup fails", async () => {
    const onLookupInvitee = vi
      .fn()
      .mockRejectedValue(new Error("Používateľ neexistuje"));
    const { onShare } = renderModal({ onLookupInvitee });

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "ghost@example.com",
    );
    await userEvent.click(screen.getByText("Pozvať"));

    expect(
      await screen.findByText("Používateľ neexistuje"),
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e-mailová adresa")).toBeInTheDocument();
    expect(onShare).not.toHaveBeenCalled();
  });

  it("shows an inline error on the form when the share write itself rejects", async () => {
    const onShare = vi.fn().mockRejectedValue(new Error("Zlyhalo zdieľanie"));
    renderModal({ onShare });

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "bob@example.com",
    );
    await userEvent.click(screen.getByText("Pozvať"));
    await userEvent.click(
      await screen.findByRole("button", { name: "Zdieľať" }),
    );

    expect(await screen.findByText("Zlyhalo zdieľanie")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e-mailová adresa")).toBeInTheDocument();
  });
});

describe("ShareListModal remove-share", () => {
  it("calls onRemoveShare with the list id and member uid", async () => {
    fetchNicknames.mockResolvedValue({ "member-uid": "bob" });
    const { onRemoveShare } = renderModal({
      listData: { sharedWith: { "member-uid": true } },
    });

    await screen.findByText("bob");
    await userEvent.click(screen.getByText("Odobrať"));

    expect(onRemoveShare).toHaveBeenCalledWith("list-1", "member-uid");
  });

  it("shows an error message inline when onRemoveShare rejects", async () => {
    fetchNicknames.mockResolvedValue({ "member-uid": "bob" });
    const onRemoveShare = vi
      .fn()
      .mockRejectedValue(new Error("Zlyhalo odobratie"));
    renderModal({
      listData: { sharedWith: { "member-uid": true } },
      onRemoveShare,
    });

    await screen.findByText("bob");
    await userEvent.click(screen.getByText("Odobrať"));

    expect(await screen.findByText("Zlyhalo odobratie")).toBeInTheDocument();
  });
});

describe("ShareListModal close affordance", () => {
  it("calls onClose when the new X button is clicked (distinct from the footer Close button)", async () => {
    const { onClose } = renderModal();

    const closeButtons = screen.getAllByRole("button", { name: "Zatvoriť" });
    expect(closeButtons).toHaveLength(2);

    await userEvent.click(closeButtons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
