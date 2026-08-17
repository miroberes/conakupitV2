import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import IncomingListSends from "./IncomingListSends";

function renderList(props = {}) {
  const onAccept = vi.fn();
  const onDecline = vi.fn();
  const result = render(
    <ThemeProvider theme={theme}>
      <IncomingListSends
        sends={[]}
        respondingId={null}
        onAccept={onAccept}
        onDecline={onDecline}
        {...props}
      />
    </ThemeProvider>,
  );
  return { ...result, onAccept, onDecline };
}

describe("IncomingListSends", () => {
  it("renders nothing when there are no pending sends", () => {
    const { container } = renderList({ sends: [] });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders one row per pending invite with the list name and sender", () => {
    renderList({
      sends: [
        { id: "send-1", listName: "Nákup", fromNickname: "alice", items: [] },
        { id: "send-2", listName: "Darčeky", fromNickname: "bob", items: [] },
      ],
    });

    expect(screen.getByText("Nákup")).toBeInTheDocument();
    expect(screen.getByText("od alice")).toBeInTheDocument();
    expect(screen.getByText("Darčeky")).toBeInTheDocument();
    expect(screen.getByText("od bob")).toBeInTheDocument();
  });

  it("calls onAccept with the full send and onDecline with just the id", async () => {
    const send = {
      id: "send-1",
      listName: "Nákup",
      fromNickname: "alice",
      items: [],
    };
    const { onAccept, onDecline } = renderList({ sends: [send] });

    await userEvent.click(screen.getByRole("button", { name: "Prijať" }));
    expect(onAccept).toHaveBeenCalledWith(send);

    await userEvent.click(screen.getByRole("button", { name: "Odmietnuť" }));
    expect(onDecline).toHaveBeenCalledWith("send-1");
  });

  it("disables both buttons for the row currently being responded to", () => {
    renderList({
      sends: [
        { id: "send-1", listName: "Nákup", fromNickname: "alice", items: [] },
      ],
      respondingId: "send-1",
    });

    expect(screen.getByRole("button", { name: "Prijať" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Odmietnuť" })).toBeDisabled();
  });
});
