import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import ListOfCounters from "./ListOfCounters";

const items = {
  a: { listItemText: "Vitamín D", count: 3 },
  b: { listItemText: "Horčík", count: 0 },
};

function renderCounters(props = {}) {
  const handlers = {
    onAdd: vi.fn().mockResolvedValue(true),
    onIncrement: vi.fn(),
    onDecrement: vi.fn(),
    onReset: vi.fn(),
    onDelete: vi.fn(),
    onResetAll: vi.fn(),
  };
  render(
    <ThemeProvider theme={theme}>
      <ListOfCounters items={items} {...handlers} {...props} />
    </ThemeProvider>,
  );
  return handlers;
}

describe("ListOfCounters", () => {
  it("shows every item with its current count", () => {
    renderCounters();

    expect(screen.getByText("Vitamín D")).toBeInTheDocument();
    expect(screen.getByText("Horčík")).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: "Vitamín D: 3" }),
    ).toHaveTextContent("3");
    expect(screen.getByRole("status", { name: "Horčík: 0" })).toHaveTextContent(
      "0",
    );
  });

  it("calls onIncrement / onDecrement with the item id", async () => {
    const { onIncrement, onDecrement } = renderCounters();

    await userEvent.click(
      screen.getByRole("button", { name: "pridať jednu dávku: Vitamín D" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "odobrať jednu dávku: Vitamín D" }),
    );

    expect(onIncrement).toHaveBeenCalledWith("a");
    expect(onDecrement).toHaveBeenCalledWith("a");
  });

  it("disables decrement and reset at 0, so the count can never go negative", async () => {
    const { onDecrement, onReset } = renderCounters();

    const minus = screen.getByRole("button", {
      name: "odobrať jednu dávku: Horčík",
    });
    const reset = screen.getByRole("button", {
      name: "vynulovať počet: Horčík",
    });
    expect(minus).toBeDisabled();
    expect(reset).toBeDisabled();

    await userEvent.click(minus);
    await userEvent.click(reset);
    expect(onDecrement).not.toHaveBeenCalled();
    expect(onReset).not.toHaveBeenCalled();
  });

  it("calls onReset with the item id when reset is pressed on a non-zero count", async () => {
    const { onReset } = renderCounters();

    await userEvent.click(
      screen.getByRole("button", { name: "vynulovať počet: Vitamín D" }),
    );

    expect(onReset).toHaveBeenCalledWith("a");
  });

  it("treats a missing count as 0", () => {
    renderCounters({ items: { x: { listItemText: "Zinok" } } });

    expect(screen.getByRole("status", { name: "Zinok: 0" })).toHaveTextContent(
      "0",
    );
  });

  it("adds an item on submit and clears the input when onAdd reports success", async () => {
    const { onAdd } = renderCounters();
    const input = screen.getByPlaceholderText("Pridať doplnok…");

    await userEvent.type(input, "Zinok{Enter}");

    expect(onAdd).toHaveBeenCalledWith("Zinok");
    expect(input).toHaveValue("");
  });

  it("keeps the typed text when onAdd reports a validation failure", async () => {
    const onAdd = vi.fn().mockResolvedValue(false);
    renderCounters({ onAdd });
    const input = screen.getByPlaceholderText("Pridať doplnok…");

    await userEvent.type(input, "ab");
    await userEvent.click(screen.getByRole("button", { name: "Pridať" }));

    expect(onAdd).toHaveBeenCalledWith("ab");
    expect(input).toHaveValue("ab");
  });

  it("asks for confirmation before deleting, and only deletes on confirm", async () => {
    const { onDelete } = renderCounters();

    await userEvent.click(
      screen.getByRole("button", { name: "zmazať: Horčík" }),
    );
    expect(onDelete).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Zmazať" }));
    expect(onDelete).toHaveBeenCalledWith("b");
  });

  it("does not delete when the confirmation is cancelled", async () => {
    const { onDelete } = renderCounters();

    await userEvent.click(
      screen.getByRole("button", { name: "zmazať: Horčík" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Zrušiť" }));

    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.queryByText("Potvrdiť zmazanie")).not.toBeInTheDocument();
  });

  it("lists supplements alphabetically regardless of insertion order, with numbers sorted numerically", () => {
    renderCounters({
      items: {
        a: { listItemText: "Zinok", count: 0 },
        b: { listItemText: "B12", count: 0 },
        c: { listItemText: "Horčík", count: 0 },
        d: { listItemText: "B2", count: 0 },
      },
    });

    const names = screen
      .getAllByRole("status")
      .map((el) => el.getAttribute("aria-label").split(":")[0]);
    expect(names).toEqual(["B2", "B12", "Horčík", "Zinok"]);
  });

  it("sorts Slovak diacritics as separate letters after their base letter", () => {
    renderCounters({
      items: {
        a: { listItemText: "Dub", count: 0 },
        b: { listItemText: "Čaj", count: 0 },
        c: { listItemText: "Cukor", count: 0 },
      },
    });

    const names = screen
      .getAllByRole("status")
      .map((el) => el.getAttribute("aria-label").split(":")[0]);
    expect(names).toEqual(["Cukor", "Čaj", "Dub"]);
  });

  it("does not mutate the items object it was given", () => {
    const given = {
      a: { listItemText: "Zinok", count: 0 },
      b: { listItemText: "Horčík", count: 0 },
    };
    renderCounters({ items: given });

    expect(Object.keys(given)).toEqual(["a", "b"]);
  });

  it("shows the empty message for an empty or not-yet-loaded list", () => {
    renderCounters({ items: {} });
    expect(
      screen.getByText("Zatiaľ žiadne doplnky. Pridajte prvý vyššie."),
    ).toBeInTheDocument();
  });

  describe("reset all", () => {
    const resetAllButton = () =>
      screen.getByRole("button", { name: "Vynulovať všetko" });

    it("is enabled when at least one counter has a count", () => {
      renderCounters();

      expect(resetAllButton()).toBeEnabled();
    });

    it("is disabled when every count is already 0", () => {
      renderCounters({
        items: {
          a: { listItemText: "Vitamín D", count: 0 },
          b: { listItemText: "Horčík" },
        },
      });

      expect(resetAllButton()).toBeDisabled();
    });

    it("is not shown for an empty list", () => {
      renderCounters({ items: {} });

      expect(
        screen.queryByRole("button", { name: "Vynulovať všetko" }),
      ).not.toBeInTheDocument();
    });

    it("asks for confirmation first and does not reset until confirmed", async () => {
      const { onResetAll } = renderCounters();

      await userEvent.click(resetAllButton());

      expect(screen.getByText("Vynulovať všetky počty?")).toBeInTheDocument();
      expect(onResetAll).not.toHaveBeenCalled();
    });

    it("resets only the counters that hold a count once confirmed", async () => {
      const { onResetAll } = renderCounters();

      await userEvent.click(resetAllButton());
      await userEvent.click(
        screen.getByRole("button", { name: "Áno, vynulovať" }),
      );

      expect(onResetAll).toHaveBeenCalledTimes(1);
      expect(onResetAll).toHaveBeenCalledWith(["a"]);
      expect(
        screen.queryByText("Vynulovať všetky počty?"),
      ).not.toBeInTheDocument();
    });

    it("does nothing when the confirmation is cancelled", async () => {
      const { onResetAll } = renderCounters();

      await userEvent.click(resetAllButton());
      await userEvent.click(screen.getByRole("button", { name: "Zrušiť" }));

      expect(onResetAll).not.toHaveBeenCalled();
      expect(
        screen.queryByText("Vynulovať všetky počty?"),
      ).not.toBeInTheDocument();
    });
  });
});
