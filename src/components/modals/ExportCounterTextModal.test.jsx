import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import { downloadTextFile } from "../../utils/downloadTextFile";
import ExportCounterTextModal from "./ExportCounterTextModal";

vi.mock("../../utils/downloadTextFile", () => ({
  downloadTextFile: vi.fn(),
}));

const TEXT = "Horčík\nVitamín D";

function renderModal(props = {}) {
  const close = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <ExportCounterTextModal
        listName="Vitamíny"
        text={TEXT}
        close={close}
        {...props}
      />
    </ThemeProvider>,
  );
  return { close };
}

function setClipboard(writeText) {
  Object.defineProperty(navigator, "clipboard", {
    value: writeText ? { writeText } : undefined,
    configurable: true,
  });
}

const textArea = () => screen.getByLabelText("Zoznam doplnkov ako čistý text");

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  downloadTextFile.mockClear();
  setClipboard(undefined);
});

describe("ExportCounterTextModal", () => {
  it("shows the text in a read-only box", () => {
    renderModal();

    expect(screen.getByText("Doplnky ako text")).toBeInTheDocument();
    expect(textArea()).toHaveValue(TEXT);
    expect(textArea()).toHaveAttribute("readonly");
  });

  it("sizes the box to the text, within sensible limits", () => {
    renderModal({ text: "A\nB" });
    expect(textArea()).toHaveAttribute("rows", "3");
  });

  it("caps the box height for long lists (it scrolls instead of growing)", () => {
    const long = Array.from({ length: 40 }, (_, i) => `Item ${i}`).join("\n");
    renderModal({ text: long });
    expect(textArea()).toHaveAttribute("rows", "12");
  });

  describe("copy", () => {
    it("copies exactly the text to the clipboard and confirms", async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      setClipboard(writeText);
      renderModal();

      await userEvent.click(screen.getByRole("button", { name: "Kopírovať" }));

      expect(writeText).toHaveBeenCalledWith(TEXT);
      expect(
        screen.getByRole("button", { name: "Skopírované" }),
      ).toBeInTheDocument();
    });

    it("goes back to 'Copy' after two seconds", async () => {
      vi.useFakeTimers();
      setClipboard(vi.fn().mockResolvedValue(undefined));
      renderModal();

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Kopírovať" }));
      });
      expect(
        screen.getByRole("button", { name: "Skopírované" }),
      ).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(
        screen.getByRole("button", { name: "Kopírovať" }),
      ).toBeInTheDocument();
    });

    it("when the clipboard is unavailable, selects the text and says how to copy it by hand", async () => {
      setClipboard(undefined); // e.g. an insecure context
      const select = vi.spyOn(HTMLTextAreaElement.prototype, "select");
      renderModal();

      await userEvent.click(screen.getByRole("button", { name: "Kopírovať" }));

      expect(select).toHaveBeenCalledTimes(1);
      expect(
        screen.getByText(/Automatické kopírovanie sa nepodarilo/),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Skopírované" }),
      ).not.toBeInTheDocument();
    });

    it("when the browser refuses (permission denied), falls back the same way", async () => {
      setClipboard(vi.fn().mockRejectedValue(new Error("denied")));
      const select = vi.spyOn(HTMLTextAreaElement.prototype, "select");
      renderModal();

      await userEvent.click(screen.getByRole("button", { name: "Kopírovať" }));

      expect(select).toHaveBeenCalledTimes(1);
      expect(
        screen.getByText(/Automatické kopírovanie sa nepodarilo/),
      ).toBeInTheDocument();
    });
  });

  describe("download", () => {
    it("saves a .txt named after the list, ending with a newline", async () => {
      renderModal();

      await userEvent.click(
        screen.getByRole("button", { name: "Stiahnuť .txt" }),
      );

      expect(downloadTextFile).toHaveBeenCalledTimes(1);
      expect(downloadTextFile).toHaveBeenCalledWith(
        "vitaminy.txt",
        "Horčík\nVitamín D\n",
      );
    });

    it("falls back to a generic file name when the list name has no usable letters", async () => {
      renderModal({ listName: "💊💊" });

      await userEvent.click(
        screen.getByRole("button", { name: "Stiahnuť .txt" }),
      );

      expect(downloadTextFile).toHaveBeenCalledWith(
        "list.txt",
        "Horčík\nVitamín D\n",
      );
    });
  });

  it("closes from the footer button", async () => {
    const { close } = renderModal();

    const closeButtons = screen.getAllByRole("button", { name: "Zatvoriť" });
    await userEvent.click(closeButtons[closeButtons.length - 1]);

    expect(close).toHaveBeenCalled();
  });
});
