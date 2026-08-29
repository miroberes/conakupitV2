import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import { fetchNicknames } from "../../services/auth";
import { useOutgoingListInvites } from "../../hooks/useOutgoingListInvites";
import ShareListModal from "./ShareListModal";

vi.mock("../../services/auth", () => ({
  fetchNicknames: vi.fn().mockResolvedValue({}),
}));

vi.mock("../../hooks/useOutgoingListInvites", () => ({
  useOutgoingListInvites: vi.fn(() => []),
}));

beforeEach(() => {
  vi.mocked(useOutgoingListInvites).mockReturnValue([]);
});

function renderModal(props = {}) {
  const onShare = vi.fn().mockResolvedValue();
  const onRemoveShare = vi.fn();
  const onRevokeInvite = vi.fn().mockResolvedValue();
  const onClose = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <ShareListModal
        listId="list-1"
        listData={{ sharedWith: {} }}
        ownerId="owner-uid"
        onShare={onShare}
        onRemoveShare={onRemoveShare}
        onRevokeInvite={onRevokeInvite}
        onClose={onClose}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onShare, onRemoveShare, onRevokeInvite, onClose };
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
  it("calls onShare with the trimmed email and clears the input on success", async () => {
    const { onShare } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "  bob@example.com  ",
    );
    await userEvent.click(screen.getByText("Pozvať"));
    await userEvent.click(
      screen.getByRole("button", { name: "Poslať pozvánku" }),
    );

    expect(onShare).toHaveBeenCalledWith("list-1", "bob@example.com");
    expect(screen.getByPlaceholderText("e-mailová adresa")).toHaveValue("");
  });

  it("shows an error message inline when onShare rejects", async () => {
    const onShare = vi
      .fn()
      .mockRejectedValue(new Error("Používateľ neexistuje"));
    renderModal({ onShare });

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "ghost@example.com",
    );
    await userEvent.click(screen.getByText("Pozvať"));
    await userEvent.click(
      screen.getByRole("button", { name: "Poslať pozvánku" }),
    );

    expect(
      await screen.findByText("Používateľ neexistuje"),
    ).toBeInTheDocument();
  });

  it("shows an echo confirm before sharing, then calls onShare on confirm", async () => {
    const { onShare } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "bob@example.com",
    );
    await userEvent.click(screen.getByText("Pozvať"));

    expect(
      screen.getByText("Poslať pozvánku na bob@example.com?"),
    ).toBeInTheDocument();
    expect(onShare).not.toHaveBeenCalled();

    await userEvent.click(
      screen.getByRole("button", { name: "Poslať pozvánku" }),
    );

    expect(onShare).toHaveBeenCalledWith("list-1", "bob@example.com");
  });

  it("Back returns from the confirm to the input keeping the typed email", async () => {
    renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "bob@example.com",
    );
    await userEvent.click(screen.getByText("Pozvať"));
    await userEvent.click(screen.getByRole("button", { name: "Späť" }));

    expect(screen.getByPlaceholderText("e-mailová adresa")).toHaveValue(
      "bob@example.com",
    );
  });
});

describe("ShareListModal pending outgoing invites", () => {
  it("lists pending outgoing invites and calls onRevokeInvite", async () => {
    vi.mocked(useOutgoingListInvites).mockReturnValue([
      { id: "l1_b@x.com", toEmailKey: "b@x.com" },
    ]);
    const { onRevokeInvite } = renderModal();

    expect(screen.getByText("b@x.com")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Zrušiť" }));

    expect(onRevokeInvite).toHaveBeenCalledWith("l1_b@x.com");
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
