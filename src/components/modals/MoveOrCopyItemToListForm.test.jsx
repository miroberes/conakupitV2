import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import MoveOrCopyItemToListForm from "./MoveOrCopyItemToListForm";

const LISTS = [
  { id: "list-1", listName: "Darčeky", ownerId: "user-1" },
  { id: "list-2", listName: "Drogéria", ownerId: "user-2" },
];

function renderForm(props = {}) {
  return render(
    <ThemeProvider theme={theme}>
      <MoveOrCopyItemToListForm
        itemText="Mlieko"
        lists={LISTS}
        currentUserId="user-1"
        ownerNicknames={{ "user-2": "bob" }}
        onCopy={vi.fn().mockResolvedValue(undefined)}
        onMove={vi.fn().mockResolvedValue(undefined)}
        onCancel={vi.fn()}
        onDone={vi.fn()}
        {...props}
      />
    </ThemeProvider>,
  );
}

describe("MoveOrCopyItemToListForm", () => {
  it("renders as a labeled group, not a separate dialog", () => {
    renderForm();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.getByRole("group", {
        name: "Kopírovať alebo presunúť do zoznamu",
      }),
    ).toBeInTheDocument();
  });

  it("shows the item's own name in the prompt", () => {
    renderForm();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("renders one row per list, tagging a list not owned by the current user with the owner's nickname", () => {
    renderForm();
    expect(screen.getByRole("button", { name: /Darčeky/ })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Drogéria.*bob/ }),
    ).toBeInTheDocument();
  });

  it("shows the empty-state message and only a Cancel button when there are no other lists", () => {
    renderForm({ lists: [] });
    expect(screen.getByText("Nemáte žiadny iný zoznam.")).toBeInTheDocument();
    expect(screen.getByText("Zrušiť")).toBeInTheDocument();
    expect(screen.queryByText("Kopírovať")).not.toBeInTheDocument();
    expect(screen.queryByText("Presunúť")).not.toBeInTheDocument();
  });

  it("disables Copy and Move until a list row is selected", () => {
    renderForm();
    expect(screen.getByText("Kopírovať")).toBeDisabled();
    expect(screen.getByText("Presunúť")).toBeDisabled();
  });

  it("selecting a row enables Copy and Move", async () => {
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: /Darčeky/ }));
    expect(screen.getByText("Kopírovať")).not.toBeDisabled();
    expect(screen.getByText("Presunúť")).not.toBeDisabled();
  });

  it("clicking Copy calls onCopy with the selected list id, then shows the copied-success message with a Close button", async () => {
    const onCopy = vi.fn().mockResolvedValue(undefined);
    const onDone = vi.fn();
    renderForm({ onCopy, onDone });

    await userEvent.click(screen.getByRole("button", { name: /Darčeky/ }));
    await userEvent.click(screen.getByText("Kopírovať"));

    expect(onCopy).toHaveBeenCalledWith("list-1");
    expect(
      screen.getByText("Položka bola skopírovaná do zoznamu Darčeky."),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByText("Zatvoriť"));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("clicking Move calls onMove with the selected list id, then shows the moved-success message with a Close button", async () => {
    const onMove = vi.fn().mockResolvedValue(undefined);
    const onDone = vi.fn();
    renderForm({ onMove, onDone });

    await userEvent.click(screen.getByRole("button", { name: /Darčeky/ }));
    await userEvent.click(screen.getByText("Presunúť"));

    expect(onMove).toHaveBeenCalledWith("list-1");
    expect(
      screen.getByText("Položka bola presunutá do zoznamu Darčeky."),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByText("Zatvoriť"));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("shows the thrown error and keeps the form usable when onCopy rejects", async () => {
    const onCopy = vi.fn().mockRejectedValue(new Error("Zlyhalo kopírovanie"));
    renderForm({ onCopy });

    await userEvent.click(screen.getByRole("button", { name: /Darčeky/ }));
    await userEvent.click(screen.getByText("Kopírovať"));

    expect(
      await screen.findByText("Chyba: Zlyhalo kopírovanie"),
    ).toBeInTheDocument();
    expect(screen.getByText("Kopírovať")).not.toBeDisabled();
  });

  it("calls onCancel when the cancel button is clicked", async () => {
    const onCancel = vi.fn();
    renderForm({ onCancel });

    await userEvent.click(screen.getByText("Zrušiť"));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe("MoveOrCopyItemToListForm move permission", () => {
  it("keeps Move disabled after selecting a row when canMove is false, but Copy becomes enabled", async () => {
    renderForm({ canMove: false });

    await userEvent.click(screen.getByRole("button", { name: /Darčeky/ }));

    expect(screen.getByText("Kopírovať")).not.toBeDisabled();
    expect(screen.getByText("Presunúť")).toBeDisabled();
  });

  it("shows a hint explaining why Move is disabled when canMove is false", () => {
    renderForm({ canMove: false });

    expect(
      screen.getByText(
        "Túto položku môžete iba kopírovať, nie presunúť, pretože ste ju nevytvorili.",
      ),
    ).toBeInTheDocument();
  });

  it("does not show the move-disabled hint when canMove is true", () => {
    renderForm({ canMove: true });

    expect(
      screen.queryByText(
        "Túto položku môžete iba kopírovať, nie presunúť, pretože ste ju nevytvorili.",
      ),
    ).not.toBeInTheDocument();
  });
});
