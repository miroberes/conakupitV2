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
        {...props}
      />
    </ThemeProvider>,
  );
  return { onAddNote, onDeleteNote, onClose };
}

describe("NotesModal", () => {
  it("shows the translated title interpolated with the item text, and the empty state", () => {
    renderModal();

    expect(screen.getByText("Diskusia: Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Zatiaľ žiadne poznámky")).toBeInTheDocument();
  });

  it("renders each note's text and author email", () => {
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
    expect(screen.getByText(/bob@example.com/)).toBeInTheDocument();
  });

  it("submits the typed note text via onAddNote and clears the field", async () => {
    const { onAddNote } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("Napíšte poznámku..."),
      "Nová poznámka",
    );
    await userEvent.click(screen.getByText("Pridať poznámku"));

    expect(onAddNote).toHaveBeenCalledWith("Nová poznámka");
    expect(screen.getByPlaceholderText("Napíšte poznámku...")).toHaveValue("");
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

    await userEvent.click(screen.getByRole("button", { name: "zmazať poznámku" }));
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

    await userEvent.click(screen.getByRole("button", { name: "zmazať poznámku" }));
    await userEvent.click(screen.getByRole("button", { name: "Zrušiť" }));

    expect(onDeleteNote).not.toHaveBeenCalled();
  });

  it("calls onClose when the close button is clicked", async () => {
    const { onClose } = renderModal();

    await userEvent.click(screen.getByText("Zatvoriť"));

    expect(onClose).toHaveBeenCalled();
  });
});
