import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import DeleteModal from "./DeleteModal";

describe("DeleteModal", () => {
  it("renders nothing when not visible", () => {
    render(
      <DeleteModal
        visible={false}
        confirm={() => {}}
        cancel={() => {}}
        listDeleting="Nákup"
      />,
    );
    expect(screen.queryByText(/Naozaj chcete zmazať/)).not.toBeInTheDocument();
  });

  it("renders the list name in bold within the translated confirm message", () => {
    render(
      <DeleteModal
        visible
        confirm={() => {}}
        cancel={() => {}}
        listDeleting="Nákup"
      />,
    );

    expect(
      screen.getByText("Nákup", { selector: "strong" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Naozaj chcete zmazať/)).toBeInTheDocument();
  });

  it("calls confirm and cancel handlers", async () => {
    const confirm = vi.fn();
    const cancel = vi.fn();
    render(
      <DeleteModal
        visible
        confirm={confirm}
        cancel={cancel}
        listDeleting="Nákup"
      />,
    );

    await userEvent.click(screen.getByText("Zmazať"));
    expect(confirm).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByText("Zrušiť"));
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
