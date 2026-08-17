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

describe("ShareListModal close affordance", () => {
  it("calls onClose when the new X button is clicked (distinct from the footer Close button)", async () => {
    const { onClose } = renderModal();

    const closeButtons = screen.getAllByRole("button", { name: "Zatvoriť" });
    expect(closeButtons).toHaveLength(2);

    await userEvent.click(closeButtons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
