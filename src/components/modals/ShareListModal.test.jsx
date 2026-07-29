import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import ShareListModal from "./ShareListModal";

function renderModal(props = {}) {
  const onShare = vi.fn().mockResolvedValue();
  const onRemoveShare = vi.fn();
  const onClose = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <ShareListModal
        listId="list-1"
        listData={{ sharedWith: {} }}
        ownerId="owner-uid"
        onShare={onShare}
        onRemoveShare={onRemoveShare}
        onClose={onClose}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onShare, onRemoveShare, onClose };
}

describe("ShareListModal translated labels", () => {
  it("shows the translated title, email placeholder, invite, and close labels", () => {
    renderModal();

    expect(screen.getByText("Zdieľať zoznam")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e-mailová adresa")).toBeInTheDocument();
    expect(screen.getByText("Pozvať")).toBeInTheDocument();
    expect(screen.getByText("Zatvoriť")).toBeInTheDocument();
  });

  it("shows the translated 'shared with' label and remove button for a member", () => {
    renderModal({
      listData: { sharedWith: { "member-uid": "bob@example.com" } },
    });

    expect(screen.getByText("Zdieľané s:")).toBeInTheDocument();
    expect(screen.getByText("Odobrať")).toBeInTheDocument();
  });
});
