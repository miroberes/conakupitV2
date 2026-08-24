import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import "../../i18n";
import AssignBatchCategoryModal from "./AssignBatchCategoryModal";

const MATCHED = [
  { text: "Mlieko", categoryName: "Mliečne" },
  { text: "Chlieb", categoryName: "Pekáreň" },
];
const UNMATCHED = ["Jogurt"];

function buildModal(props = {}) {
  return (
    <ThemeProvider theme={theme}>
      <AssignBatchCategoryModal
        visible
        matched={MATCHED}
        unmatched={UNMATCHED}
        categories={["Mliečne", "Pekáreň", "Ovocie"]}
        catalogError={null}
        onConfirm={vi.fn().mockResolvedValue(true)}
        onSkip={vi.fn()}
        {...props}
      />
    </ThemeProvider>
  );
}

function renderModal(props = {}) {
  const onConfirm = props.onConfirm ?? vi.fn().mockResolvedValue(true);
  const onSkip = props.onSkip ?? vi.fn();
  const { rerender } = render(buildModal({ ...props, onConfirm, onSkip }));
  return {
    onConfirm,
    onSkip,
    rerender: (nextProps) =>
      rerender(buildModal({ onConfirm, onSkip, ...nextProps })),
  };
}

describe("AssignBatchCategoryModal", () => {
  it("renders nothing when not visible", () => {
    renderModal({ visible: false });
    expect(
      screen.queryByText("Priradiť kategórie novým položkám"),
    ).not.toBeInTheDocument();
  });

  it("groups matched items under their existing category and unmatched under Nezaradené", () => {
    renderModal();
    expect(
      screen.getByText("Mliečne", { selector: "strong" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Mlieko/)).toBeInTheDocument();
    expect(
      screen.getByText("Pekáreň", { selector: "strong" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Chlieb/)).toBeInTheDocument();
    expect(
      screen.getByText("Nezaradené", { selector: "strong" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Jogurt/)).toBeInTheDocument();
  });

  it("disables Confirm until a category is typed when there are unmatched lines", async () => {
    renderModal();
    expect(screen.getByText("Pridať")).toBeDisabled();

    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    expect(screen.getByText("Pridať")).not.toBeDisabled();
  });

  it("re-groups the unmatched line under the typed category live, before confirming", async () => {
    renderModal();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    expect(
      screen.getByText("Ovocie", { selector: "strong" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Nezaradené")).not.toBeInTheDocument();
  });

  it("calls onConfirm with the typed category and default false toggles", async () => {
    const { onConfirm } = renderModal();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(screen.getByText("Pridať"));
    expect(onConfirm).toHaveBeenCalledWith("Ovocie", false, false);
  });

  it("passes moveMatched=true when the toggle is checked", async () => {
    const { onConfirm } = renderModal();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Presunúť už katalogizované položky do tejto kategórie",
      }),
    );
    await userEvent.click(screen.getByText("Pridať"));
    expect(onConfirm).toHaveBeenCalledWith("Ovocie", true, false);
  });

  it("passes skipCatalogSave=true when that checkbox is checked", async () => {
    const { onConfirm } = renderModal();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Neukladať položky aj do katalógu",
      }),
    );
    await userEvent.click(screen.getByText("Pridať"));
    expect(onConfirm).toHaveBeenCalledWith("Ovocie", false, true);
  });

  it("hides the move-matched toggle when there are no matched lines", () => {
    renderModal({ matched: [] });
    expect(
      screen.queryByRole("checkbox", {
        name: "Presunúť už katalogizované položky do tejto kategórie",
      }),
    ).not.toBeInTheDocument();
  });

  it("hides the catalog-save checkbox and the Skip button when there are no unmatched lines", () => {
    renderModal({ unmatched: [] });
    expect(
      screen.queryByRole("checkbox", {
        name: "Neukladať položky aj do katalógu",
      }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Preskočiť")).not.toBeInTheDocument();
  });

  it("enables Confirm with a blank category when there are no unmatched lines", () => {
    renderModal({ unmatched: [] });
    expect(screen.getByText("Pridať")).not.toBeDisabled();
  });

  it("calls onSkip, not onConfirm, when Skip is clicked", async () => {
    const { onConfirm, onSkip } = renderModal();
    await userEvent.click(screen.getByText("Preskočiť"));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("shows an error and does not call onConfirm for a too-short category", async () => {
    const { onConfirm } = renderModal();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "ab");
    await userEvent.click(screen.getByText("Pridať"));
    expect(
      screen.getByText(/Kategória musí mať aspoň 3 znaky/),
    ).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("shows catalogError inline when present", () => {
    renderModal({ catalogError: "network down" });
    expect(screen.getByText(/network down/)).toBeInTheDocument();
  });

  it("clears a stale too-short-category error left over from a previous batch once a new batch is shown (issue #192 review finding 6)", async () => {
    const onSkip = vi.fn().mockResolvedValue(undefined);
    const { rerender } = renderModal({ unmatched: ["Jogurt"], onSkip });

    await userEvent.type(screen.getByPlaceholderText("Kategória"), "ab");
    await userEvent.click(screen.getByText("Pridať"));
    expect(
      screen.getByText(/Kategória musí mať aspoň 3 znaky/),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByText("Preskočiť"));

    // Simulate the parent replacing pendingBatchAssignment with a fresh,
    // unrelated batch. The modal component itself is never unmounted (it
    // just returns null while `visible` is false), so its internal state
    // must be the thing clearing the stale error, not a remount.
    rerender({ matched: [], unmatched: ["Maslo"] });

    expect(
      screen.queryByText(/Kategória musí mať aspoň 3 znaky/),
    ).not.toBeInTheDocument();
  });

  it("disables the Skip button while a skip is in flight so a double-click cannot double-invoke onSkip (issue #192 review finding 7)", async () => {
    let resolveSkip;
    const onSkip = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveSkip = resolve;
        }),
    );
    renderModal({ onSkip });

    await userEvent.click(screen.getByText("Preskočiť"));
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Preskočiť")).toBeDisabled();

    // A second click while still submitting must not re-invoke onSkip.
    await userEvent.click(screen.getByText("Preskočiť"));
    expect(onSkip).toHaveBeenCalledTimes(1);

    resolveSkip();
    await waitFor(() =>
      expect(screen.getByText("Preskočiť")).not.toBeDisabled(),
    );
  });
});
