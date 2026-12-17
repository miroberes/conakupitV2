import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import theme from "../../theme";
import { downloadTextFile } from "../../utils/downloadTextFile";
import ListOfCounters from "./ListOfCounters";

vi.mock("../../utils/downloadTextFile", () => ({
  downloadTextFile: vi.fn(),
}));

const TODAY = "2026-11-29";
const YESTERDAY = "2026-11-28";
const TWO_DAYS_AGO = "2026-11-27";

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
    onEdit: vi.fn().mockResolvedValue(undefined),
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

    expect(onAdd).toHaveBeenCalledWith("Zinok", "");
    expect(input).toHaveValue("");
  });

  it("keeps the typed text when onAdd reports a validation failure", async () => {
    const onAdd = vi.fn().mockResolvedValue(false);
    renderCounters({ onAdd });
    const input = screen.getByPlaceholderText("Pridať doplnok…");

    await userEvent.type(input, "ab");
    await userEvent.click(screen.getByRole("button", { name: "Pridať" }));

    expect(onAdd).toHaveBeenCalledWith("ab", "");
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

  describe("edit name", () => {
    const openRename = (name = "Vitamín D") =>
      userEvent.click(screen.getByRole("button", { name: `upraviť: ${name}` }));
    const nameInput = () => screen.getByPlaceholderText("Názov doplnku");
    const save = () =>
      userEvent.click(screen.getByRole("button", { name: "Uložiť" }));

    it("opens a dialog pre-filled with the current name", async () => {
      renderCounters();

      await openRename();

      expect(screen.getByText("Upraviť doplnok")).toBeInTheDocument();
      expect(nameInput()).toHaveValue("Vitamín D");
    });

    it("renames to the trimmed new name and closes the dialog", async () => {
      const { onEdit } = renderCounters();

      await openRename();
      await userEvent.clear(nameInput());
      await userEvent.type(nameInput(), "  Vitamín D3  ");
      await save();

      expect(onEdit).toHaveBeenCalledWith("a", { name: "Vitamín D3" });
      expect(screen.queryByText("Upraviť doplnok")).not.toBeInTheDocument();
    });

    it("does not write when the name is unchanged", async () => {
      const { onEdit } = renderCounters();

      await openRename();
      await save();

      expect(onEdit).not.toHaveBeenCalled();
      expect(screen.queryByText("Upraviť doplnok")).not.toBeInTheDocument();
    });

    it("allows changing only the capitalisation (an item is not a duplicate of itself)", async () => {
      const { onEdit } = renderCounters();

      await openRename();
      await userEvent.clear(nameInput());
      await userEvent.type(nameInput(), "vitamín d");
      await save();

      expect(onEdit).toHaveBeenCalledWith("a", { name: "vitamín d" });
    });

    it("rejects a name that is too short and keeps the dialog open", async () => {
      const { onEdit } = renderCounters();

      await openRename();
      await userEvent.clear(nameInput());
      await userEvent.type(nameInput(), "ab");
      await save();

      expect(
        screen.getByText("Položka zoznamu musí mať aspoň 3 znaky"),
      ).toBeInTheDocument();
      expect(onEdit).not.toHaveBeenCalled();
      expect(screen.getByText("Upraviť doplnok")).toBeInTheDocument();
    });

    it("rejects a name already used by another supplement (case-insensitive)", async () => {
      const { onEdit } = renderCounters();

      await openRename();
      await userEvent.clear(nameInput());
      await userEvent.type(nameInput(), "horčík");
      await save();

      expect(
        screen.getByText("Táto položka sa už v zozname nachádza"),
      ).toBeInTheDocument();
      expect(onEdit).not.toHaveBeenCalled();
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
      const { onEdit } = renderCounters();

      await openRename();
      await userEvent.clear(nameInput());
      await userEvent.type(nameInput(), "Abandoned");
      await userEvent.click(screen.getByRole("button", { name: "Zrušiť" }));
      expect(onEdit).not.toHaveBeenCalled();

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

    // Vitamín D was taken 5 times two days ago; Horčík never.
    const twoDaysAgoItems = {
      a: { listItemText: "Vitamín D", history: { [TWO_DAYS_AGO]: 5 } },
      b: { listItemText: "Horčík" },
    };
    const goBackTwoDays = async () => {
      await userEvent.click(prevDay());
      await userEvent.click(prevDay());
    };

    it("two days back shows that day's doses on a read-only list", async () => {
      renderCounters({ items: twoDaysAgoItems });

      await goBackTwoDays();

      expect(dateInput()).toHaveValue(TWO_DAYS_AGO);
      expect(screen.getByText("Vitamín D")).toBeInTheDocument();
      expect(screen.getByText("5")).toBeInTheDocument();
      expect(screen.getByText("Horčík")).toBeInTheDocument();
      expect(
        screen.getByText("Dni pred včerajškom sa nedajú upravovať."),
      ).toBeInTheDocument();
    });

    it("offers no way to change anything before yesterday", async () => {
      renderCounters({ items: twoDaysAgoItems });

      await goBackTwoDays();

      [
        "pridať jednu dávku: Vitamín D",
        "odobrať jednu dávku: Vitamín D",
        "vynulovať počet: Vitamín D",
        "upraviť: Vitamín D",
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
      onEdit: vi.fn(),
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

  describe("categories", () => {
    const categories = [
      { id: "c-vit", name: "Vitamíny" },
      { id: "c-min", name: "Minerály" },
    ];
    const categoryNames = ["Vitamíny", "Minerály"];
    const categorised = {
      a: {
        listItemText: "Vitamín D",
        categoryId: "c-vit",
        history: { [TODAY]: 3 },
      },
      b: { listItemText: "Vitamín C", categoryId: "c-vit" },
      c: { listItemText: "Zinok", categoryId: "c-min" },
      d: { listItemText: "Horčík" },
    };
    const headers = () =>
      screen.getAllByText(/\(\d+\)$/).map((el) => el.textContent);
    const rowOrder = () =>
      screen
        .getAllByRole("status")
        .map((el) => el.getAttribute("aria-label").split(":")[0]);

    describe("grouping", () => {
      it("shows no category headers while no supplement has a category", () => {
        renderCounters({ categories, categoryNames });

        expect(screen.queryByText(/\(\d+\)$/)).not.toBeInTheDocument();
      });

      it("groups supplements under category headers with their count, alphabetically, like the shopping list", () => {
        renderCounters({ items: categorised, categories, categoryNames });

        // "Nezaradené" (no category) sorts in among the names, as in shopping lists
        expect(headers()).toEqual([
          "Minerály (1)",
          "Nezaradené (1)",
          "Vitamíny (2)",
        ]);
      });

      it("sorts supplements alphabetically within each group", () => {
        renderCounters({ items: categorised, categories, categoryNames });

        expect(rowOrder()).toEqual([
          "Zinok",
          "Horčík",
          "Vitamín C",
          "Vitamín D",
        ]);
      });

      it("keeps every control working inside a group", async () => {
        const { onIncrement } = renderCounters({
          items: categorised,
          categories,
          categoryNames,
        });

        await userEvent.click(
          screen.getByRole("button", { name: "pridať jednu dávku: Zinok" }),
        );

        expect(onIncrement).toHaveBeenCalledWith("c", TODAY);
      });

      it("treats a category that no longer exists as no category", () => {
        renderCounters({
          items: { a: { listItemText: "Vitamín D", categoryId: "deleted" } },
          categories,
          categoryNames,
        });

        // no usable category anywhere, so no headers and the supplement still shows
        expect(screen.queryByText(/\(\d+\)$/)).not.toBeInTheDocument();
        expect(screen.getByText("Vitamín D")).toBeInTheDocument();
      });

      it("shows the headers on a day before yesterday that has doses, with nothing editable", () => {
        const withDoses = {
          ...categorised,
          a: { ...categorised.a, history: { [TWO_DAYS_AGO]: 2 } },
        };
        renderCounters({ items: withDoses, categories, categoryNames });

        fireEvent.change(screen.getByLabelText("Deň"), {
          target: { value: TWO_DAYS_AGO },
        });

        expect(headers()).toEqual([
          "Minerály (1)",
          "Nezaradené (1)",
          "Vitamíny (2)",
        ]);
        expect(
          screen.queryByRole("button", { name: /pridať jednu dávku/ }),
        ).not.toBeInTheDocument();
      });

      it("still exports a flat, alphabetical list of names (no category headings)", async () => {
        renderCounters({ items: categorised, categories, categoryNames });

        await userEvent.click(
          screen.getByRole("button", { name: "Exportovať ako text" }),
        );

        expect(
          screen.getByLabelText("Zoznam doplnkov ako čistý text"),
        ).toHaveValue("Horčík\nVitamín C\nVitamín D\nZinok");
      });
    });

    describe("adding with a category", () => {
      const addCategory = () =>
        screen.getByRole("combobox", { name: "Kategória" });
      const addInput = () => screen.getByPlaceholderText("Pridať doplnok…");

      it("adds with no category by default", async () => {
        const { onAdd } = renderCounters({ categories, categoryNames });
        expect(addCategory()).toHaveValue("");

        await userEvent.type(addInput(), "Zinok{Enter}");

        expect(onAdd).toHaveBeenCalledWith("Zinok", "");
      });

      it("adds into the chosen category", async () => {
        const { onAdd } = renderCounters({ categories, categoryNames });

        await userEvent.selectOptions(addCategory(), "Minerály");
        await userEvent.type(addInput(), "Zinok{Enter}");

        expect(onAdd).toHaveBeenCalledWith("Zinok", "Minerály");
      });

      it("keeps the chosen category after adding, so several in a row go to the same place", async () => {
        const { onAdd } = renderCounters({ categories, categoryNames });
        await userEvent.selectOptions(addCategory(), "Minerály");

        await userEvent.type(addInput(), "Zinok{Enter}");
        await userEvent.type(addInput(), "Horčík{Enter}");

        expect(onAdd).toHaveBeenNthCalledWith(1, "Zinok", "Minerály");
        expect(onAdd).toHaveBeenNthCalledWith(2, "Horčík", "Minerály");
        expect(addCategory()).toHaveValue("Minerály");
      });

      it("adds into a brand-new category typed by the person", async () => {
        const { onAdd } = renderCounters({ categories, categoryNames });

        await userEvent.selectOptions(addCategory(), "Nová kategória…");
        await userEvent.type(
          screen.getByPlaceholderText("Kategória"),
          "Bylinky",
        );
        await userEvent.type(addInput(), "Medovka{Enter}");

        expect(onAdd).toHaveBeenCalledWith("Medovka", "Bylinky");
      });

      it("keeps the typed name and category when the add is rejected", async () => {
        renderCounters({
          categories,
          categoryNames,
          onAdd: vi.fn().mockResolvedValue(false),
        });
        await userEvent.selectOptions(addCategory(), "Minerály");

        await userEvent.type(addInput(), "ab{Enter}");

        expect(addInput()).toHaveValue("ab");
        expect(addCategory()).toHaveValue("Minerály");
      });

      it("offers no category picker while looking at a past day (nothing can be added)", async () => {
        renderCounters({ categories, categoryNames });

        await userEvent.click(
          screen.getByRole("button", { name: "predchádzajúci deň" }),
        );

        expect(
          screen.queryByRole("combobox", { name: "Kategória" }),
        ).not.toBeInTheDocument();
      });
    });

    describe("editing the category", () => {
      const open = (name = "Vitamín D") =>
        userEvent.click(
          screen.getByRole("button", { name: `upraviť: ${name}` }),
        );
      const dialogCategory = () =>
        within(screen.getByText("Upraviť doplnok").parentElement).getByRole(
          "combobox",
          { name: "Kategória" },
        );
      const save = () =>
        userEvent.click(screen.getByRole("button", { name: "Uložiť" }));
      const setup = (extra = {}) =>
        renderCounters({
          items: categorised,
          categories,
          categoryNames,
          ...extra,
        });

      it("opens with the supplement's current category selected", async () => {
        setup();

        await open("Vitamín D");

        expect(dialogCategory()).toHaveValue("Vitamíny");
      });

      it("opens on 'no category' for an uncategorised supplement", async () => {
        setup();

        await open("Horčík");

        expect(dialogCategory()).toHaveValue("");
      });

      it("moves a supplement to another category, changing nothing else", async () => {
        const { onEdit } = setup();

        await open("Vitamín D");
        await userEvent.selectOptions(dialogCategory(), "Minerály");
        await save();

        expect(onEdit).toHaveBeenCalledWith("a", { categoryName: "Minerály" });
      });

      it("categorises a supplement that had none", async () => {
        const { onEdit } = setup();

        await open("Horčík");
        await userEvent.selectOptions(dialogCategory(), "Minerály");
        await save();

        expect(onEdit).toHaveBeenCalledWith("d", { categoryName: "Minerály" });
      });

      it("removes the category when 'no category' is chosen (an empty name means clear)", async () => {
        const { onEdit } = setup();

        await open("Vitamín D");
        await userEvent.selectOptions(dialogCategory(), "");
        await save();

        expect(onEdit).toHaveBeenCalledWith("a", { categoryName: "" });
      });

      it("moves to a brand-new category typed in the dialog", async () => {
        const { onEdit } = setup();

        await open("Vitamín D");
        await userEvent.selectOptions(dialogCategory(), "Nová kategória…");
        await userEvent.type(
          screen.getByPlaceholderText("Kategória"),
          "Bylinky",
        );
        await save();

        expect(onEdit).toHaveBeenCalledWith("a", { categoryName: "Bylinky" });
      });

      it("sends the name and the category together when both changed", async () => {
        const { onEdit } = setup();

        await open("Vitamín D");
        const nameField = screen.getByPlaceholderText("Názov doplnku");
        await userEvent.clear(nameField);
        await userEvent.type(nameField, "Vitamín D3");
        await userEvent.selectOptions(dialogCategory(), "Minerály");
        await save();

        expect(onEdit).toHaveBeenCalledWith("a", {
          name: "Vitamín D3",
          categoryName: "Minerály",
        });
      });

      it("writes nothing when saved without changing anything", async () => {
        const { onEdit } = setup();

        await open("Vitamín D");
        await save();

        expect(onEdit).not.toHaveBeenCalled();
      });

      it("rejects a new category name that is too short and keeps the dialog open", async () => {
        const { onEdit } = setup();

        await open("Vitamín D");
        await userEvent.selectOptions(dialogCategory(), "Nová kategória…");
        await userEvent.type(screen.getByPlaceholderText("Kategória"), "ab");
        await save();

        expect(
          screen.getByText("Kategória musí mať aspoň 3 znaky"),
        ).toBeInTheDocument();
        expect(onEdit).not.toHaveBeenCalled();
        expect(screen.getByText("Upraviť doplnok")).toBeInTheDocument();
      });

      it("treats an orphaned category (deleted since) as none, so saving unchanged still writes nothing", async () => {
        const { onEdit } = setup({
          items: { a: { listItemText: "Vitamín D", categoryId: "deleted" } },
        });

        await open("Vitamín D");
        expect(dialogCategory()).toHaveValue("");
        await save();

        expect(onEdit).not.toHaveBeenCalled();
      });
    });
  });

  describe("sync notice", () => {
    const PENDING = { hasPendingWrites: true, fromCache: true };
    const OFFLINE = { hasPendingWrites: false, fromCache: true };
    const SYNCED = { hasPendingWrites: false, fromCache: false };
    const PENDING_TEXT = /Zatiaľ neuložené na server/;
    const OFFLINE_TEXT = /Nepodarilo sa spojiť so serverom/;

    const noop = {
      onAdd: vi.fn(),
      onIncrement: vi.fn(),
      onDecrement: vi.fn(),
      onReset: vi.fn(),
      onDelete: vi.fn(),
      onResetAll: vi.fn(),
      onEdit: vi.fn(),
    };
    const tree = (sync) => (
      <ThemeProvider theme={theme}>
        <ListOfCounters items={items} sync={sync} {...noop} />
      </ThemeProvider>
    );
    const advance = (ms) =>
      act(() => {
        vi.advanceTimersByTime(ms);
      });

    beforeEach(() => {
      vi.useFakeTimers(); // full fake timers: the notice is time-driven
      vi.setSystemTime(new Date(2026, 10, 29, 12, 0, 0));
    });

    it("shows nothing when everything is confirmed by the server", () => {
      render(tree(SYNCED));

      advance(60000);

      expect(screen.queryByText(PENDING_TEXT)).not.toBeInTheDocument();
      expect(screen.queryByText(OFFLINE_TEXT)).not.toBeInTheDocument();
    });

    it("shows nothing when no sync info is given at all (mock backend)", () => {
      renderCounters();

      expect(screen.queryByText(PENDING_TEXT)).not.toBeInTheDocument();
      expect(screen.queryByText(OFFLINE_TEXT)).not.toBeInTheDocument();
    });

    it("does not flash for a normal fast sync: waits before warning", () => {
      const { rerender } = render(tree(PENDING));

      advance(3000);
      expect(screen.queryByText(PENDING_TEXT)).not.toBeInTheDocument();

      rerender(tree(SYNCED)); // the server acknowledged in time
      advance(10000);
      expect(screen.queryByText(PENDING_TEXT)).not.toBeInTheDocument();
    });

    it("warns that taps are only on this device once they stay unacknowledged", () => {
      render(tree(PENDING));

      advance(4000);

      expect(screen.getByText(PENDING_TEXT)).toBeInTheDocument();
    });

    it("goes away as soon as the server catches up", () => {
      const { rerender } = render(tree(PENDING));
      advance(4000);
      expect(screen.getByText(PENDING_TEXT)).toBeInTheDocument();

      rerender(tree(SYNCED));

      expect(screen.queryByText(PENDING_TEXT)).not.toBeInTheDocument();
    });

    it("warns that the data may be out of date when the server stays unreachable", () => {
      render(tree(OFFLINE));

      advance(4000);

      expect(screen.getByText(OFFLINE_TEXT)).toBeInTheDocument();
      expect(screen.queryByText(PENDING_TEXT)).not.toBeInTheDocument();
    });

    it("does not warn about stale data during a normal quick load from the cache", () => {
      const { rerender } = render(tree(OFFLINE));

      advance(1000);
      rerender(tree(SYNCED));
      advance(10000);

      expect(screen.queryByText(OFFLINE_TEXT)).not.toBeInTheDocument();
    });

    it("shows only the unsynced warning when both apply (it matters more)", () => {
      render(tree(PENDING)); // pending writes while from cache

      advance(4000);

      expect(screen.getByText(PENDING_TEXT)).toBeInTheDocument();
      expect(screen.queryByText(OFFLINE_TEXT)).not.toBeInTheDocument();
    });

    it("is also visible while browsing a past day, since the data is just as stale", () => {
      render(tree(OFFLINE));
      advance(4000);

      fireEvent.click(
        screen.getByRole("button", { name: "predchádzajúci deň" }),
      );

      expect(screen.getByText(OFFLINE_TEXT)).toBeInTheDocument();
    });

    it("is announced politely, not as an alert", () => {
      render(tree(PENDING));
      advance(4000);

      expect(screen.getByText(PENDING_TEXT)).toHaveAttribute(
        "aria-live",
        "polite",
      );
    });
  });

  describe("missed flag", () => {
    // Today is 2026-11-29. Added on 1 Nov, so every day since can be judged.
    const addedLongAgo = { toDate: () => new Date(2026, 10, 1, 10, 0, 0) };
    const supplement = (history, createdAt = addedLongAgo) => ({
      x: { listItemText: "Vitamín D", createdAt, history },
    });
    const flag = () => screen.queryByText(/^Nebrané \d+ dn/);

    it("flags a supplement missed for 3 days in a row", () => {
      // last taken on the 25th; missed the 26th, 27th and 28th
      renderCounters({ items: supplement({ "2026-11-25": 1 }) });

      expect(screen.getByText(/Nebrané 3 dni v rade/)).toBeInTheDocument();
    });

    it("does not flag 2 days (it has to be MORE than 2)", () => {
      renderCounters({ items: supplement({ "2026-11-26": 1 }) });

      expect(flag()).not.toBeInTheDocument();
    });

    it("does not flag a supplement taken yesterday", () => {
      renderCounters({ items: supplement({ "2026-11-28": 1 }) });

      expect(flag()).not.toBeInTheDocument();
    });

    it("does not count today against you while it is still in progress", () => {
      // 2 missed days (27th, 28th) plus an untouched today is still not 3
      renderCounters({ items: supplement({ "2026-11-26": 1 }) });

      expect(flag()).not.toBeInTheDocument();
    });

    it("is cleared the moment it is taken today, however long it was missed", () => {
      const { rerender } = render(
        <ThemeProvider theme={theme}>
          <ListOfCounters
            items={supplement({ "2026-11-20": 1 })}
            onAdd={vi.fn()}
            onIncrement={vi.fn()}
            onDecrement={vi.fn()}
            onReset={vi.fn()}
            onDelete={vi.fn()}
            onResetAll={vi.fn()}
            onEdit={vi.fn()}
          />
        </ThemeProvider>,
      );
      expect(screen.getByText(/Nebrané 8 dní v rade/)).toBeInTheDocument();

      rerender(
        <ThemeProvider theme={theme}>
          <ListOfCounters
            items={supplement({ "2026-11-20": 1, [TODAY]: 1 })}
            onAdd={vi.fn()}
            onIncrement={vi.fn()}
            onDecrement={vi.fn()}
            onReset={vi.fn()}
            onDelete={vi.fn()}
            onResetAll={vi.fn()}
            onEdit={vi.fn()}
          />
        </ThemeProvider>,
      );

      expect(flag()).not.toBeInTheDocument();
    });

    it("shows how many days, using the right Slovak plural (3-4 dni, 5+ dní)", () => {
      renderCounters({
        items: supplement({ "2026-11-24": 1 }), // missed 25..28 = 4 days
      });
      expect(screen.getByText(/Nebrané 4 dni v rade/)).toBeInTheDocument();
      cleanup();

      renderCounters({
        items: supplement({ "2026-11-23": 1 }), // missed 24..28 = 5 days
      });
      expect(screen.getByText(/Nebrané 5 dní v rade/)).toBeInTheDocument();
    });

    it("is translated into English too", async () => {
      await i18n.changeLanguage("en");
      try {
        renderCounters({ items: supplement({ "2026-11-25": 1 }) });

        expect(screen.getByText(/Missed 3 days in a row/)).toBeInTheDocument();
      } finally {
        await i18n.changeLanguage("sk");
      }
    });

    it("does not blame a new supplement for days before it was added", () => {
      // added yesterday: no full day has passed yet
      renderCounters({
        items: supplement({}, { toDate: () => new Date(2026, 10, 28, 9) }),
      });

      expect(flag()).not.toBeInTheDocument();
    });

    it("flags a never-taken supplement once 3 full days have passed since it was added", () => {
      // added on the 25th: the 26th, 27th and 28th were all missed
      renderCounters({
        items: supplement({}, { toDate: () => new Date(2026, 10, 25, 9) }),
      });

      expect(screen.getByText(/Nebrané 3 dni v rade/)).toBeInTheDocument();
    });

    it("does not flag while the creation time is not yet known", () => {
      renderCounters({ items: supplement({}, null) });

      expect(flag()).not.toBeInTheDocument();
    });

    it("flags each supplement on its own", () => {
      renderCounters({
        items: {
          a: {
            listItemText: "Vitamín D",
            createdAt: addedLongAgo,
            history: { "2026-11-28": 1 },
          },
          b: {
            listItemText: "Horčík",
            createdAt: addedLongAgo,
            history: { "2026-11-20": 1 },
          },
          c: {
            listItemText: "Zinok",
            createdAt: addedLongAgo,
            history: { [TODAY]: 2 },
          },
        },
      });

      expect(screen.getAllByText(/Nebrané \d+ dn/)).toHaveLength(1);
      const row = screen.getByText("Horčík").closest("[data-zero]");
      expect(row).toHaveTextContent(/Nebrané 8 dní v rade/);
    });

    it("sits on the row, whose controls keep working", async () => {
      const { onIncrement } = renderCounters({
        items: supplement({ "2026-11-25": 1 }),
      });

      await userEvent.click(
        screen.getByRole("button", { name: "pridať jednu dávku: Vitamín D" }),
      );

      expect(onIncrement).toHaveBeenCalledWith("x", TODAY);
    });

    it("is not shown when looking back at a past day (it is about now)", async () => {
      renderCounters({ items: supplement({ "2026-11-25": 1 }) });
      expect(screen.getByText(/Nebrané 3 dni v rade/)).toBeInTheDocument();

      await userEvent.click(
        screen.getByRole("button", { name: "predchádzajúci deň" }),
      );

      expect(flag()).not.toBeInTheDocument();
    });

    it("does not change what the export contains", async () => {
      renderCounters({ items: supplement({ "2026-11-25": 1 }) });

      await userEvent.click(
        screen.getByRole("button", { name: "Exportovať ako text" }),
      );

      expect(
        screen.getByLabelText("Zoznam doplnkov ako čistý text"),
      ).toHaveValue("Vitamín D");
    });

    describe("at midnight", () => {
      beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 10, 29, 23, 59, 30));
      });

      it("a day that ends untaken tips a 2-day miss over into a flag", () => {
        // last taken on the 26th: the 27th and 28th missed (2), the 29th is today
        renderCounters({ items: supplement({ "2026-11-26": 1 }) });
        expect(flag()).not.toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(60 * 1000);
        });

        // it is now the 30th, and the whole of the 29th went by untaken
        expect(screen.getByText(/Nebrané 3 dni v rade/)).toBeInTheDocument();
      });
    });
  });

  describe("editing yesterday", () => {
    const prevDay = () =>
      screen.getByRole("button", { name: "predchádzajúci deň" });
    const nextDay = () =>
      screen.getByRole("button", { name: "nasledujúci deň" });
    const dateInput = () => screen.getByLabelText("Deň");
    const goToYesterday = () => userEvent.click(prevDay());
    const EDIT_NOTE = "Dávky z včerajška môžete ešte opraviť.";
    const NOTHING_LOGGED =
      "Včera nebolo zaznamenané nič. Pomocou + doplňte dávky, ktoré ste užili.";
    const noop = {
      onAdd: vi.fn(),
      onIncrement: vi.fn(),
      onDecrement: vi.fn(),
      onReset: vi.fn(),
      onDelete: vi.fn(),
      onResetAll: vi.fn(),
      onEdit: vi.fn(),
    };

    it("shows yesterday's doses, not today's, with the controls to change them", async () => {
      renderCounters(); // Vitamín D: 3 today, 5 yesterday

      await goToYesterday();

      expect(dateInput()).toHaveValue(YESTERDAY);
      expect(
        screen.getByRole("status", { name: "Vitamín D: 5" }),
      ).toBeInTheDocument();
      expect(screen.getByText(EDIT_NOTE)).toBeInTheDocument();
      [
        "pridať jednu dávku: Vitamín D",
        "odobrať jednu dávku: Vitamín D",
        "vynulovať počet: Vitamín D",
      ].forEach((name) =>
        expect(screen.getByRole("button", { name })).toBeInTheDocument(),
      );
    });

    it("writes to yesterday's date, never today's", async () => {
      const { onIncrement, onDecrement, onReset } = renderCounters();
      await goToYesterday();

      await userEvent.click(
        screen.getByRole("button", { name: "pridať jednu dávku: Vitamín D" }),
      );
      await userEvent.click(
        screen.getByRole("button", { name: "odobrať jednu dávku: Vitamín D" }),
      );
      await userEvent.click(
        screen.getByRole("button", { name: "vynulovať počet: Vitamín D" }),
      );

      expect(onIncrement).toHaveBeenCalledWith("a", YESTERDAY);
      expect(onDecrement).toHaveBeenCalledWith("a", YESTERDAY);
      expect(onReset).toHaveBeenCalledWith("a", YESTERDAY);
      [onIncrement, onDecrement, onReset].forEach((fn) =>
        expect(fn).not.toHaveBeenCalledWith("a", TODAY),
      );
    });

    it("cannot go below 0: minus and reset are disabled for a supplement not taken yesterday", async () => {
      renderCounters(); // Horčík has no doses at all
      await goToYesterday();

      expect(
        screen.getByRole("button", { name: "odobrať jednu dávku: Horčík" }),
      ).toBeDisabled();
      expect(
        screen.getByRole("button", { name: "vynulovať počet: Horčík" }),
      ).toBeDisabled();
    });

    it("offers only the dose controls: nothing about the list itself", async () => {
      renderCounters();

      await goToYesterday();

      [
        "upraviť: Vitamín D",
        "zmazať: Vitamín D",
        "Vynulovať všetko",
        "Pridať",
      ].forEach((name) =>
        expect(screen.queryByRole("button", { name })).not.toBeInTheDocument(),
      );
      expect(
        screen.queryByPlaceholderText("Pridať doplnok…"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("combobox", { name: "Kategória" }),
      ).not.toBeInTheDocument();
      // the export is about which supplements there are, so it stays
      expect(
        screen.getByRole("button", { name: "Exportovať ako text" }),
      ).toBeInTheDocument();
    });

    it("does not show the missed flag on yesterday (it is about now)", async () => {
      renderCounters({
        items: {
          x: {
            listItemText: "Vitamín D",
            createdAt: { toDate: () => new Date(2026, 10, 1, 10) },
            history: { "2026-11-20": 1 },
          },
        },
      });
      expect(screen.getByText(/Nebrané 8 dní v rade/)).toBeInTheDocument();

      await goToYesterday();

      expect(screen.queryByText(/Nebrané \d+ dn/)).not.toBeInTheDocument();
    });

    describe("when nothing was logged yesterday", () => {
      // three supplements, no doses on any day before today
      const nothingYesterday = {
        a: { listItemText: "Vitamín D", history: { [TODAY]: 1 } },
        b: { listItemText: "Horčík" },
        c: { listItemText: "Zinok" },
      };

      it("says so, and still lists every supplement so the doses can be filled in", async () => {
        renderCounters({ items: nothingYesterday });

        await goToYesterday();

        expect(screen.getByText(NOTHING_LOGGED)).toBeInTheDocument();
        ["Vitamín D", "Horčík", "Zinok"].forEach((name) =>
          expect(
            screen.getByRole("status", { name: `${name}: 0` }),
          ).toBeInTheDocument(),
        );
        // unlike an older day, which would show only "no doses recorded"
        expect(
          screen.queryByText("V tento deň nie sú zaznamenané žiadne dávky."),
        ).not.toBeInTheDocument();
      });

      it("lets each missed dose be added after the fact", async () => {
        const { onIncrement } = renderCounters({ items: nothingYesterday });
        await goToYesterday();

        await userEvent.click(
          screen.getByRole("button", { name: "pridať jednu dávku: Horčík" }),
        );
        await userEvent.click(
          screen.getByRole("button", { name: "pridať jednu dávku: Zinok" }),
        );

        expect(onIncrement).toHaveBeenNthCalledWith(1, "b", YESTERDAY);
        expect(onIncrement).toHaveBeenNthCalledWith(2, "c", YESTERDAY);
      });

      it("drops the hint as soon as something has been logged for yesterday", () => {
        const { rerender } = render(
          <ThemeProvider theme={theme}>
            <ListOfCounters items={nothingYesterday} {...noop} />
          </ThemeProvider>,
        );
        fireEvent.click(prevDay());
        expect(screen.getByText(NOTHING_LOGGED)).toBeInTheDocument();

        rerender(
          <ThemeProvider theme={theme}>
            <ListOfCounters
              items={{
                ...nothingYesterday,
                b: { listItemText: "Horčík", history: { [YESTERDAY]: 1 } },
              }}
              {...noop}
            />
          </ThemeProvider>,
        );

        expect(screen.queryByText(NOTHING_LOGGED)).not.toBeInTheDocument();
        expect(
          screen.getByRole("status", { name: "Horčík: 1" }),
        ).toBeInTheDocument();
      });

      it("does not show the hint when something was logged yesterday", async () => {
        renderCounters(); // Vitamín D has 5 yesterday

        await goToYesterday();

        expect(screen.queryByText(NOTHING_LOGGED)).not.toBeInTheDocument();
      });

      it("tints the supplements at 0, as on today's list", async () => {
        renderCounters({ items: nothingYesterday });

        await goToYesterday();

        expect(screen.getByText("Horčík").closest("[data-zero]")).toHaveStyle({
          backgroundColor: theme.colors.clayTint,
        });
      });
    });

    it("still shows the empty message when there are no supplements at all", async () => {
      renderCounters({ items: {} });

      await goToYesterday();

      expect(
        screen.getByText("Zatiaľ žiadne doplnky. Pridajte prvý vyššie."),
      ).toBeInTheDocument();
      expect(screen.queryByText(NOTHING_LOGGED)).not.toBeInTheDocument();
    });

    it("keeps the category grouping around the editable rows", async () => {
      renderCounters({
        items: {
          a: {
            listItemText: "Vitamín D",
            categoryId: "c-vit",
            history: { [YESTERDAY]: 2 },
          },
          b: { listItemText: "Zinok", categoryId: "c-min" },
        },
        categories: [
          { id: "c-vit", name: "Vitamíny" },
          { id: "c-min", name: "Minerály" },
        ],
        categoryNames: ["Vitamíny", "Minerály"],
      });

      await goToYesterday();

      expect(screen.getByText("Minerály (1)")).toBeInTheDocument();
      expect(screen.getByText("Vitamíny (1)")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "pridať jednu dávku: Zinok" }),
      ).toBeInTheDocument();
    });

    it("the day before yesterday is read-only again, and navigating forward returns to editable", async () => {
      renderCounters();
      await goToYesterday();
      await userEvent.click(prevDay());

      expect(
        screen.queryByRole("button", { name: /pridať jednu dávku/ }),
      ).not.toBeInTheDocument();

      await userEvent.click(nextDay());

      expect(
        screen.getByRole("button", { name: "pridať jednu dávku: Vitamín D" }),
      ).toBeInTheDocument();
      expect(screen.getByText(EDIT_NOTE)).toBeInTheDocument();
    });

    it("the Today shortcut leaves yesterday and restores the full list", async () => {
      renderCounters();
      await goToYesterday();

      await userEvent.click(screen.getByRole("button", { name: "Dnes" }));

      expect(dateInput()).toHaveValue(TODAY);
      expect(
        screen.getByPlaceholderText("Pridať doplnok…"),
      ).toBeInTheDocument();
    });

    it("filling in a forgotten yesterday ends a missed streak, clearing the flag on today's list", () => {
      const longAgo = { toDate: () => new Date(2026, 10, 1, 10) };
      const supplementWith = (history) => ({
        x: { listItemText: "Vitamín D", createdAt: longAgo, history },
      });
      const tree = (history) => (
        <ThemeProvider theme={theme}>
          <ListOfCounters items={supplementWith(history)} {...noop} />
        </ThemeProvider>
      );
      // last taken on the 24th, nothing since: missed the 25th..28th
      const { rerender } = render(tree({ "2026-11-24": 2 }));
      expect(screen.getByText(/Nebrané 4 dni v rade/)).toBeInTheDocument();

      // yesterday's dose is added after the fact
      rerender(tree({ "2026-11-24": 2, [YESTERDAY]: 1 }));

      expect(screen.queryByText(/Nebrané \d+ dn/)).not.toBeInTheDocument();
    });

    describe("at midnight", () => {
      beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 10, 29, 23, 59, 30));
      });

      it("the day being edited becomes read-only once it is no longer yesterday", () => {
        renderCounters();
        fireEvent.click(prevDay()); // editing the 28th, which is yesterday
        expect(screen.getByText(EDIT_NOTE)).toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(60 * 1000);
        });

        // it is now the 30th, so the 28th is two days back
        expect(dateInput()).toHaveValue(YESTERDAY);
        expect(
          screen.getByText("Dni pred včerajškom sa nedajú upravovať."),
        ).toBeInTheDocument();
        expect(
          screen.queryByRole("button", { name: /pridať jednu dávku/ }),
        ).not.toBeInTheDocument();
      });
    });
  });
});
