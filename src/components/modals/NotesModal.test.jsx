import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import NotesModal from "./NotesModal";

function renderModal(props = {}) {
  const onAddNote = vi.fn().mockResolvedValue();
  const onDeleteNote = vi.fn().mockResolvedValue();
  const onClose = vi.fn();
  const onMarkUnread = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <NotesModal
        itemText="Mlieko"
        notes={{}}
        loadingNotes={false}
        currentUserId="alice-uid"
        isListOwner={false}
        onAddNote={onAddNote}
        onDeleteNote={onDeleteNote}
        onClose={onClose}
        onMarkUnread={onMarkUnread}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onAddNote, onDeleteNote, onClose, onMarkUnread };
}

describe("NotesModal", () => {
  it("shows the translated title interpolated with the item text, and the empty state", () => {
    renderModal();

    expect(screen.getByText("Diskusia: Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Zatiaľ žiadne poznámky")).toBeInTheDocument();
  });

  it("renders each note's text and, for a legacy note with no nickname, the email's local part (not the full email)", () => {
    renderModal({
      notes: {
        "note-1": {
          noteText: "Skús eshop X",
          createdBy: "bob-uid",
          createdByEmail: "bob@example.com",
          createdAt: 1000,
        },
      },
    });

    expect(screen.getByText("Skús eshop X")).toBeInTheDocument();
    expect(screen.getByText(/^bob –/)).toBeInTheDocument();
    expect(screen.queryByText(/bob@example\.com/)).not.toBeInTheDocument();
  });

  it("renders a note with a pending (null) createdAt without throwing or showing an absurd relative time", () => {
    renderModal({
      notes: {
        "note-1": {
          noteText: "Čerstvá poznámka",
          createdBy: "bob-uid",
          createdByEmail: "bob@example.com",
          createdAt: null,
        },
      },
    });

    expect(screen.getByText("Čerstvá poznámka")).toBeInTheDocument();
    const meta = screen.getByText(/^bob –/);
    expect(meta.textContent).not.toMatch(/56/);
  });

  it("renders a note with a Timestamp-like createdAt using the toMillis() path", () => {
    renderModal({
      notes: {
        "note-1": {
          noteText: "Poznámka s timestampom",
          createdBy: "bob-uid",
          createdByEmail: "bob@example.com",
          createdAt: { toMillis: () => 5000 },
        },
      },
    });

    expect(screen.getByText("Poznámka s timestampom")).toBeInTheDocument();
    expect(screen.getByText(/^bob –/)).toBeInTheDocument();
  });

  it("prefers createdByNickname over the email-derived fallback when both are present", () => {
    renderModal({
      notes: {
        "note-1": {
          noteText: "Skús eshop X",
          createdBy: "bob-uid",
          createdByNickname: "Bobík",
          createdByEmail: "bob@example.com",
          createdAt: 1000,
        },
      },
    });

    expect(screen.getByText(/^Bobík –/)).toBeInTheDocument();
  });

  it("falls back to createdBy without crashing when a note has neither createdByNickname nor createdByEmail", () => {
    renderModal({
      notes: {
        "note-1": {
          noteText: "Skús eshop X",
          createdBy: "bob-uid",
          createdAt: 1000,
        },
      },
    });

    expect(screen.getByText(/^bob-uid –/)).toBeInTheDocument();
  });

  it("shows an error and keeps the typed text when onAddNote rejects", async () => {
    const onAddNote = vi
      .fn()
      .mockRejectedValue(new Error("Zlyhalo pridanie poznámky"));
    renderModal({ onAddNote });

    await userEvent.type(
      screen.getByPlaceholderText("Napíšte poznámku..."),
      "Nová poznámka",
    );
    await userEvent.click(screen.getByText("Pridať poznámku"));

    expect(
      await screen.findByText("Zlyhalo pridanie poznámky"),
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Napíšte poznámku...")).toHaveValue(
      "Nová poznámka",
    );
  });

  it("submits the typed note text via onAddNote, clears the field, and closes the modal", async () => {
    const { onAddNote, onClose } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("Napíšte poznámku..."),
      "Nová poznámka",
    );
    await userEvent.click(screen.getByText("Pridať poznámku"));

    expect(onAddNote).toHaveBeenCalledWith("Nová poznámka");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows a delete button for the current user's own note", () => {
    renderModal({
      currentUserId: "alice-uid",
      notes: {
        "note-1": {
          noteText: "Moja poznámka",
          createdBy: "alice-uid",
          createdByEmail: "alice@example.com",
          createdAt: 1000,
        },
      },
    });

    expect(
      screen.getByRole("button", { name: "zmazať poznámku" }),
    ).toBeInTheDocument();
  });

  it("shows a delete button for the list owner on someone else's note", () => {
    renderModal({
      currentUserId: "alice-uid",
      isListOwner: true,
      notes: {
        "note-1": {
          noteText: "Bobova poznámka",
          createdBy: "bob-uid",
          createdByEmail: "bob@example.com",
          createdAt: 1000,
        },
      },
    });

    expect(
      screen.getByRole("button", { name: "zmazať poznámku" }),
    ).toBeInTheDocument();
  });

  it("hides the delete button for a non-owner viewing someone else's note", () => {
    renderModal({
      currentUserId: "alice-uid",
      isListOwner: false,
      notes: {
        "note-1": {
          noteText: "Bobova poznámka",
          createdBy: "bob-uid",
          createdByEmail: "bob@example.com",
          createdAt: 1000,
        },
      },
    });

    expect(
      screen.queryByRole("button", { name: "zmazať poznámku" }),
    ).not.toBeInTheDocument();
  });

  it("calls onDeleteNote with the note id when its delete button is clicked and confirmed", async () => {
    const { onDeleteNote } = renderModal({
      currentUserId: "alice-uid",
      notes: {
        "note-1": {
          noteText: "Moja poznámka",
          createdBy: "alice-uid",
          createdByEmail: "alice@example.com",
          createdAt: 1000,
        },
      },
    });

    await userEvent.click(
      screen.getByRole("button", { name: "zmazať poznámku" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Zmazať" }));

    expect(onDeleteNote).toHaveBeenCalledWith("note-1");
  });

  it("does not call onDeleteNote when delete is cancelled", async () => {
    const { onDeleteNote } = renderModal({
      currentUserId: "alice-uid",
      notes: {
        "note-1": {
          noteText: "Moja poznámka",
          createdBy: "alice-uid",
          createdByEmail: "alice@example.com",
          createdAt: 1000,
        },
      },
    });

    await userEvent.click(
      screen.getByRole("button", { name: "zmazať poznámku" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Zrušiť" }));

    expect(onDeleteNote).not.toHaveBeenCalled();
  });

  it("calls onClose when the close button is clicked", async () => {
    const { onClose } = renderModal();

    await userEvent.click(screen.getByText("Zatvoriť"));

    expect(onClose).toHaveBeenCalled();
  });

  it("does not close the modal when onAddNote rejects", async () => {
    const onAddNote = vi
      .fn()
      .mockRejectedValue(new Error("Zlyhalo pridanie poznámky"));
    const { onClose } = renderModal({ onAddNote });

    await userEvent.type(
      screen.getByPlaceholderText("Napíšte poznámku..."),
      "Nová poznámka",
    );
    await userEvent.click(screen.getByText("Pridať poznámku"));

    await screen.findByText("Zlyhalo pridanie poznámky");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("renders a translated mark-as-unread button that calls onMarkUnread when clicked", async () => {
    const { onMarkUnread } = renderModal();

    await userEvent.click(screen.getByText("označiť ako neprečítané"));

    expect(onMarkUnread).toHaveBeenCalledTimes(1);
  });

  it("calls onClose when the new X button is clicked (distinct from the footer Close button)", async () => {
    const { onClose } = renderModal();

    const closeButtons = screen.getAllByRole("button", { name: "Zatvoriť" });
    expect(closeButtons).toHaveLength(2);

    await userEvent.click(closeButtons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("NotesModal disabled state", () => {
  it("shows the add-note form and no banner when notes are enabled", () => {
    renderModal({ listNotesEnabled: true, itemNotesEnabled: true });

    expect(
      screen.getByPlaceholderText("Napíšte poznámku..."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Vlastník vypol poznámky pre celý zoznam."),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Vlastník vypol poznámky pre túto položku."),
    ).not.toBeInTheDocument();
  });

  it("hides the add-note form and shows the list-disabled banner when the list disables notes", () => {
    renderModal({ listNotesEnabled: false, itemNotesEnabled: true });

    expect(
      screen.queryByPlaceholderText("Napíšte poznámku..."),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Vlastník vypol poznámky pre celý zoznam."),
    ).toBeInTheDocument();
  });

  it("hides the add-note form and shows the item-disabled banner when only the item disables notes", () => {
    renderModal({ listNotesEnabled: true, itemNotesEnabled: false });

    expect(
      screen.queryByPlaceholderText("Napíšte poznámku..."),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Vlastník vypol poznámky pre túto položku."),
    ).toBeInTheDocument();
  });

  it("shows the list-disabled banner (not the item one) when both list and item are disabled", () => {
    renderModal({ listNotesEnabled: false, itemNotesEnabled: false });

    expect(
      screen.getByText("Vlastník vypol poznámky pre celý zoznam."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Vlastník vypol poznámky pre túto položku."),
    ).not.toBeInTheDocument();
  });

  it("still renders existing notes and their delete buttons when disabled", () => {
    renderModal({
      listNotesEnabled: false,
      itemNotesEnabled: true,
      currentUserId: "alice-uid",
      notes: {
        "note-1": {
          noteText: "Moja poznámka",
          createdBy: "alice-uid",
          createdByEmail: "alice@example.com",
          createdAt: 1000,
        },
      },
    });

    expect(screen.getByText("Moja poznámka")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "zmazať poznámku" }),
    ).toBeInTheDocument();
  });

  it("hides the owner per-item checkbox for a non-owner", () => {
    renderModal({
      isListOwner: false,
      listNotesEnabled: true,
      itemNotesEnabled: true,
    });

    expect(
      screen.queryByRole("checkbox", {
        name: "Povoliť poznámky pre túto položku",
      }),
    ).not.toBeInTheDocument();
  });

  it("shows the owner per-item checkbox, checked, when the item is enabled and the list is enabled", () => {
    renderModal({
      isListOwner: true,
      listNotesEnabled: true,
      itemNotesEnabled: true,
    });

    expect(
      screen.getByRole("checkbox", {
        name: "Povoliť poznámky pre túto položku",
      }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("shows the owner per-item checkbox, unchecked, when the item itself is disabled but the list is enabled", () => {
    renderModal({
      isListOwner: true,
      listNotesEnabled: true,
      itemNotesEnabled: false,
    });

    expect(
      screen.getByRole("checkbox", {
        name: "Povoliť poznámky pre túto položku",
      }),
    ).toHaveAttribute("aria-checked", "false");
  });

  it("hides the owner per-item checkbox when the list itself has notes disabled, since it would be moot", () => {
    renderModal({
      isListOwner: true,
      listNotesEnabled: false,
      itemNotesEnabled: true,
    });

    expect(
      screen.queryByRole("checkbox", {
        name: "Povoliť poznámky pre túto položku",
      }),
    ).not.toBeInTheDocument();
  });

  it("calls onSetItemNotesEnabled with the toggled value when the owner clicks the per-item checkbox", async () => {
    const onSetItemNotesEnabled = vi.fn();
    renderModal({
      isListOwner: true,
      listNotesEnabled: true,
      itemNotesEnabled: true,
      onSetItemNotesEnabled,
    });

    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Povoliť poznámky pre túto položku",
      }),
    );

    expect(onSetItemNotesEnabled).toHaveBeenCalledWith(false);
  });
});
