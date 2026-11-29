import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import { downloadTextFile } from "../../utils/downloadTextFile";
import ListOfCounters from "./ListOfCounters";

vi.mock("../../utils/downloadTextFile", () => ({
  downloadTextFile: vi.fn(),
}));

const TODAY = "2026-11-29";
const YESTERDAY = "2026-11-28";

// Vitamín D: 3 today and 5 yesterday. Horčík: nothing logged on any day.
const items = {
  a: { listItemText: "Vitamín D", history: { [TODAY]: 3, [YESTERDAY]: 5 } },
  b: { listItemText: "Horčík" },
};

// Only Date is faked, so userEvent and the other timers stay real.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 29, 12, 0, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

function renderCounters(props = {}) {
  const handlers = {
    onAdd: vi.fn().mockResolvedValue(true),
    onIncrement: vi.fn(),
    onDecrement: vi.fn(),
    onReset: vi.fn(),
    onDelete: vi.fn(),
    onResetAll: vi.fn(),
    onRename: vi.fn().mockResolvedValue(undefined),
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

    // every write names the day it applies to: today's local date
    expect(onIncrement).toHaveBeenCalledWith("a", TODAY);
    expect(onDecrement).toHaveBeenCalledWith("a", TODAY);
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

    expect(onReset).toHaveBeenCalledWith("a", TODAY);
  });

  it("treats an item with no history as 0", () => {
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
      expect(onResetAll).toHaveBeenCalledWith(["a"], TODAY);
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

  describe("rename", () => {
    const openRename = (name = "Vitamín D") =>
      userEvent.click(
        screen.getByRole("button", { name: `premenovať: ${name}` }),
      );
    const nameInput = () => screen.getByPlaceholderText("Názov doplnku");
    const save = () =>
      userEvent.click(screen.getByRole("button", { name: "Uložiť" }));

    it("opens a dialog pre-filled with the current name", async () => {
      renderCounters();

      await openRename();

      expect(screen.getByText("Premenovať doplnok")).toBeInTheDocument();
      expect(nameInput()).toHaveValue("Vitamín D");
    });

    it("renames to the trimmed new name and closes the dialog", async () => {
      const { onRename } = renderCounters();

      await openRename();
      await userEvent.clear(nameInput());
      await userEvent.type(nameInput(), "  Vitamín D3  ");
      await save();

      expect(onRename).toHaveBeenCalledWith("a", "Vitamín D3");
      expect(screen.queryByText("Premenovať doplnok")).not.toBeInTheDocument();
    });

    it("does not write when the name is unchanged", async () => {
      const { onRename } = renderCounters();

      await openRename();
      await save();

      expect(onRename).not.toHaveBeenCalled();
      expect(screen.queryByText("Premenovať doplnok")).not.toBeInTheDocument();
    });

    it("allows changing only the capitalisation (an item is not a duplicate of itself)", async () => {
      const { onRename } = renderCounters();

      await openRename();
      await userEvent.clear(nameInput());
      await userEvent.type(nameInput(), "vitamín d");
      await save();

      expect(onRename).toHaveBeenCalledWith("a", "vitamín d");
    });

    it("rejects a name that is too short and keeps the dialog open", async () => {
      const { onRename } = renderCounters();

      await openRename();
      await userEvent.clear(nameInput());
      await userEvent.type(nameInput(), "ab");
      await save();

      expect(
        screen.getByText("Položka zoznamu musí mať aspoň 3 znaky"),
      ).toBeInTheDocument();
      expect(onRename).not.toHaveBeenCalled();
      expect(screen.getByText("Premenovať doplnok")).toBeInTheDocument();
    });

    it("rejects a name already used by another supplement (case-insensitive)", async () => {
      const { onRename } = renderCounters();

      await openRename();
      await userEvent.clear(nameInput());
      await userEvent.type(nameInput(), "horčík");
      await save();

      expect(
        screen.getByText("Táto položka sa už v zozname nachádza"),
      ).toBeInTheDocument();
      expect(onRename).not.toHaveBeenCalled();
    });

    it("clears the error as soon as the user edits the name again", async () => {
      renderCounters();

      await openRename();
      await userEvent.clear(nameInput());
      await userEvent.type(nameInput(), "ab");
      await save();
      await userEvent.type(nameInput(), "c");

      expect(
        screen.queryByText("Položka zoznamu musí mať aspoň 3 znaky"),
      ).not.toBeInTheDocument();
    });

    it("does nothing when cancelled, and reopens pre-filled with the saved name, not the abandoned draft", async () => {
      const { onRename } = renderCounters();

      await openRename();
      await userEvent.clear(nameInput());
      await userEvent.type(nameInput(), "Abandoned");
      await userEvent.click(screen.getByRole("button", { name: "Zrušiť" }));
      expect(onRename).not.toHaveBeenCalled();

      await openRename();
      expect(nameInput()).toHaveValue("Vitamín D");
    });
  });

  describe("day history", () => {
    const dateInput = () => screen.getByLabelText("Deň");
    const prevDay = () =>
      screen.getByRole("button", { name: "predchádzajúci deň" });
    const nextDay = () =>
      screen.getByRole("button", { name: "nasledujúci deň" });

    it("starts on today, with the date picker showing today and next-day disabled", () => {
      renderCounters();

      expect(dateInput()).toHaveValue(TODAY);
      expect(dateInput()).toHaveAttribute("max", TODAY);
      expect(nextDay()).toBeDisabled();
      expect(
        screen.queryByRole("button", { name: "Dnes" }),
      ).not.toBeInTheDocument();
    });

    it("shows only today's doses on the editable list, not other days'", () => {
      renderCounters();

      // Vitamín D has 5 yesterday, but today's list shows today's 3
      expect(
        screen.getByRole("status", { name: "Vitamín D: 3" }),
      ).toBeInTheDocument();
    });

    it("a day with nothing logged yet starts at 0, while earlier days keep their doses", () => {
      renderCounters({
        items: {
          x: { listItemText: "Zinok", history: { [YESTERDAY]: 4 } },
        },
      });

      expect(
        screen.getByRole("status", { name: "Zinok: 0" }),
      ).toBeInTheDocument();
    });

    it("previous day shows that day's doses on a read-only list", async () => {
      renderCounters();

      await userEvent.click(prevDay());

      expect(dateInput()).toHaveValue(YESTERDAY);
      expect(screen.getByText("Vitamín D")).toBeInTheDocument();
      expect(screen.getByText("5")).toBeInTheDocument();
      expect(screen.getByText("Horčík")).toBeInTheDocument();
      expect(
        screen.getByText("Minulé dni sa nedajú upravovať."),
      ).toBeInTheDocument();
    });

    it("offers no way to change anything on a past day", async () => {
      renderCounters();

      await userEvent.click(prevDay());

      [
        "pridať jednu dávku: Vitamín D",
        "odobrať jednu dávku: Vitamín D",
        "vynulovať počet: Vitamín D",
        "premenovať: Vitamín D",
        "zmazať: Vitamín D",
        "Vynulovať všetko",
        "Pridať",
      ].forEach((name) => {
        expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
      });
      expect(
        screen.queryByPlaceholderText("Pridať doplnok…"),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("shows a message instead of a list of zeros when nothing was taken that day", async () => {
      renderCounters();

      await userEvent.click(prevDay());
      await userEvent.click(prevDay()); // two days ago: nothing logged

      expect(
        screen.getByText("V tento deň nie sú zaznamenané žiadne dávky."),
      ).toBeInTheDocument();
      expect(screen.queryByText("Vitamín D")).not.toBeInTheDocument();
    });

    it("lists supplements with zero doses too, muted, on a day when others were taken", async () => {
      renderCounters();

      await userEvent.click(prevDay());

      expect(screen.getByText("Horčík")).toBeInTheDocument();
      expect(screen.getByText("0")).toBeInTheDocument();
    });

    it("next day moves forward, and returning to today restores the editable list", async () => {
      renderCounters();
      await userEvent.click(prevDay());
      expect(nextDay()).toBeEnabled();

      await userEvent.click(nextDay());

      expect(dateInput()).toHaveValue(TODAY);
      expect(
        screen.getByRole("status", { name: "Vitamín D: 3" }),
      ).toBeInTheDocument();
      expect(
        screen.getByPlaceholderText("Pridať doplnok…"),
      ).toBeInTheDocument();
    });

    it("the Today button appears only on a past day and returns to today", async () => {
      renderCounters();
      await userEvent.click(prevDay());
      await userEvent.click(prevDay());

      await userEvent.click(screen.getByRole("button", { name: "Dnes" }));

      expect(dateInput()).toHaveValue(TODAY);
      expect(
        screen.getByRole("status", { name: "Vitamín D: 3" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Dnes" }),
      ).not.toBeInTheDocument();
    });

    it("picking a past date from the date picker shows that day", () => {
      renderCounters();

      fireEvent.change(dateInput(), { target: { value: YESTERDAY } });

      expect(dateInput()).toHaveValue(YESTERDAY);
      expect(screen.getByText("5")).toBeInTheDocument();
    });

    it("cannot view the future: a later date falls back to today", () => {
      renderCounters();
      fireEvent.change(dateInput(), { target: { value: YESTERDAY } });

      fireEvent.change(dateInput(), { target: { value: "2026-12-25" } });

      expect(dateInput()).toHaveValue(TODAY);
      expect(
        screen.getByRole("status", { name: "Vitamín D: 3" }),
      ).toBeInTheDocument();
    });

    it("ignores a cleared or invalid date instead of breaking", () => {
      renderCounters();
      fireEvent.change(dateInput(), { target: { value: YESTERDAY } });

      fireEvent.change(dateInput(), { target: { value: "" } });

      expect(dateInput()).toHaveValue(YESTERDAY);
      expect(screen.getByText("5")).toBeInTheDocument();
    });

    it("never calls a write handler while browsing past days", async () => {
      const handlers = renderCounters();

      await userEvent.click(prevDay());
      await userEvent.click(nextDay());
      await userEvent.click(prevDay());

      expect(handlers.onIncrement).not.toHaveBeenCalled();
      expect(handlers.onDecrement).not.toHaveBeenCalled();
      expect(handlers.onReset).not.toHaveBeenCalled();
      expect(handlers.onResetAll).not.toHaveBeenCalled();
      expect(handlers.onAdd).not.toHaveBeenCalled();
    });

    describe("at midnight", () => {
      beforeEach(() => {
        vi.useFakeTimers(); // full fake timers: we advance the clock ourselves
        vi.setSystemTime(new Date(2026, 10, 29, 23, 59, 30));
      });

      it("rolls the editable list over to a fresh day at 0, and writes go to the new day", () => {
        const handlers = renderCounters();
        expect(
          screen.getByRole("status", { name: "Vitamín D: 3" }),
        ).toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(60 * 1000);
        });

        expect(dateInput()).toHaveValue("2026-11-30");
        expect(
          screen.getByRole("status", { name: "Vitamín D: 0" }),
        ).toBeInTheDocument();
        fireEvent.click(
          screen.getByRole("button", { name: "pridať jednu dávku: Vitamín D" }),
        );
        expect(handlers.onIncrement).toHaveBeenCalledWith("a", "2026-11-30");
      });

      it("keeps showing the day the person navigated to, which is now simply further in the past", () => {
        renderCounters();
        fireEvent.click(prevDay()); // viewing 2026-11-28, read-only

        act(() => {
          vi.advanceTimersByTime(60 * 1000);
        });

        expect(dateInput()).toHaveValue(YESTERDAY);
        expect(screen.getByText("5")).toBeInTheDocument();
        expect(nextDay()).toBeEnabled();
      });
    });
  });

  describe("rows with no doses", () => {
    const TINT = theme.colors.clayTint;
    const rowOf = (name) => screen.getByText(name).closest("[data-zero]");

    const noop = {
      onAdd: vi.fn(),
      onIncrement: vi.fn(),
      onDecrement: vi.fn(),
      onReset: vi.fn(),
      onDelete: vi.fn(),
      onResetAll: vi.fn(),
      onRename: vi.fn(),
    };
    const tree = (listItems) => (
      <ThemeProvider theme={theme}>
        <ListOfCounters items={listItems} {...noop} />
      </ThemeProvider>
    );

    it("tints a supplement that is still at 0 today, and only that one", () => {
      renderCounters();

      // Horčík has no doses today; Vitamín D has 3
      expect(rowOf("Horčík")).toHaveAttribute("data-zero", "true");
      expect(rowOf("Horčík")).toHaveStyle({ backgroundColor: TINT });
      expect(rowOf("Vitamín D")).toHaveAttribute("data-zero", "false");
      expect(rowOf("Vitamín D")).not.toHaveStyle({ backgroundColor: TINT });
    });

    it("treats a brand-new supplement (no history yet) as still at 0", () => {
      renderCounters({ items: { x: { listItemText: "Zinok" } } });

      expect(rowOf("Zinok")).toHaveStyle({ backgroundColor: TINT });
    });

    it("drops the tint as soon as the first dose is counted, and brings it back when reset to 0", () => {
      const { rerender } = render(
        tree({ x: { listItemText: "Zinok", history: {} } }),
      );
      expect(rowOf("Zinok")).toHaveStyle({ backgroundColor: TINT });

      rerender(tree({ x: { listItemText: "Zinok", history: { [TODAY]: 1 } } }));
      expect(rowOf("Zinok")).toHaveAttribute("data-zero", "false");
      expect(rowOf("Zinok")).not.toHaveStyle({ backgroundColor: TINT });

      rerender(tree({ x: { listItemText: "Zinok", history: { [TODAY]: 0 } } }));
      expect(rowOf("Zinok")).toHaveStyle({ backgroundColor: TINT });
    });

    it("is about today's count only: doses on other days do not clear it", () => {
      renderCounters({
        items: { x: { listItemText: "Zinok", history: { [YESTERDAY]: 9 } } },
      });

      expect(rowOf("Zinok")).toHaveStyle({ backgroundColor: TINT });
    });

    it("marks supplements that were not taken on a past day the same way", async () => {
      renderCounters();

      await userEvent.click(
        screen.getByRole("button", { name: "predchádzajúci deň" }),
      );

      // yesterday: Vitamín D 5, Horčík nothing
      expect(rowOf("Horčík")).toHaveStyle({ backgroundColor: TINT });
      expect(rowOf("Vitamín D")).not.toHaveStyle({ backgroundColor: TINT });
    });

    it("does not rely on color alone: the 0 is still shown as text", () => {
      renderCounters();

      expect(
        screen.getByRole("status", { name: "Horčík: 0" }),
      ).toHaveTextContent("0");
    });
  });

  describe("export as text", () => {
    const exportButton = () =>
      screen.getByRole("button", { name: "Exportovať ako text" });
    const textArea = () =>
      screen.getByLabelText("Zoznam doplnkov ako čistý text");

    it("offers an export button when the list has supplements", () => {
      renderCounters();

      expect(exportButton()).toBeInTheDocument();
    });

    it("has nothing to export for an empty list, so offers no button", () => {
      renderCounters({ items: {} });

      expect(
        screen.queryByRole("button", { name: "Exportovať ako text" }),
      ).not.toBeInTheDocument();
    });

    it("has no button while the list is still loading", () => {
      renderCounters({ items: null, loading: true });

      expect(
        screen.queryByRole("button", { name: "Exportovať ako text" }),
      ).not.toBeInTheDocument();
    });

    it("opens a dialog with just the names, alphabetically, and no counters", async () => {
      renderCounters(); // Vitamín D has 3 doses today and 5 yesterday

      await userEvent.click(exportButton());

      expect(textArea()).toHaveValue("Horčík\nVitamín D");
      expect(textArea().value).not.toMatch(/\d/);
    });

    it("exports the same list on a past day, still with no counters", async () => {
      renderCounters();
      await userEvent.click(
        screen.getByRole("button", { name: "predchádzajúci deň" }),
      );

      await userEvent.click(exportButton());

      expect(textArea()).toHaveValue("Horčík\nVitamín D");
    });

    it("keeps the general reset to today only, while export stays available on past days", async () => {
      renderCounters();
      expect(
        screen.getByRole("button", { name: "Vynulovať všetko" }),
      ).toBeInTheDocument();

      await userEvent.click(
        screen.getByRole("button", { name: "predchádzajúci deň" }),
      );

      expect(
        screen.queryByRole("button", { name: "Vynulovať všetko" }),
      ).not.toBeInTheDocument();
      expect(exportButton()).toBeInTheDocument();
    });

    it("names the downloaded file after the list", async () => {
      renderCounters({ listName: "Moje vitamíny" });

      await userEvent.click(exportButton());
      await userEvent.click(
        screen.getByRole("button", { name: "Stiahnuť .txt" }),
      );

      expect(downloadTextFile).toHaveBeenCalledWith(
        "moje-vitaminy.txt",
        "Horčík\nVitamín D\n",
      );
    });

    it("closes the dialog", async () => {
      renderCounters();
      await userEvent.click(exportButton());

      const closeButtons = screen.getAllByRole("button", { name: "Zatvoriť" });
      await userEvent.click(closeButtons[closeButtons.length - 1]);

      expect(
        screen.queryByLabelText("Zoznam doplnkov ako čistý text"),
      ).not.toBeInTheDocument();
    });

    it("exporting changes nothing: no write handler is called", async () => {
      const handlers = renderCounters();

      await userEvent.click(exportButton());

      Object.values(handlers).forEach((fn) =>
        expect(fn).not.toHaveBeenCalled(),
      );
    });
  });
});
