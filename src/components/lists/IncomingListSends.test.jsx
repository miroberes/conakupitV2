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

  it("starts collapsed even when items are present", () => {
    renderList({
      sends: [
        {
          id: "send-1",
          listName: "Nákup",
          fromNickname: "alice",
          items: [{ text: "Mlieko", categoryName: "Mliečne" }],
        },
      ],
    });

    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("expands to show items grouped by category when the invite is tapped", async () => {
    renderList({
      sends: [
        {
          id: "send-1",
          listName: "Nákup",
          fromNickname: "alice",
          items: [
            { text: "Mlieko", categoryName: "Mliečne" },
            { text: "Chlieb", categoryName: null },
          ],
        },
      ],
    });

    await userEvent.click(screen.getByRole("button", { name: /Nákup/ }));

    expect(screen.getByText("Mliečne (1)")).toBeInTheDocument();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Nezaradené (1)")).toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
  });

  it("collapses again on a second tap", async () => {
    renderList({
      sends: [
        {
          id: "send-1",
          listName: "Nákup",
          fromNickname: "alice",
          items: [{ text: "Mlieko", categoryName: "Mliečne" }],
        },
      ],
    });

    const toggle = screen.getByRole("button", { name: /Nákup/ });
    await userEvent.click(toggle);
    expect(screen.getByText("Mlieko")).toBeInTheDocument();

    await userEvent.click(toggle);
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("expands invites independently", async () => {
    renderList({
      sends: [
        {
          id: "send-1",
          listName: "Nákup",
          fromNickname: "alice",
          items: [{ text: "Mlieko", categoryName: "Mliečne" }],
        },
        {
          id: "send-2",
          listName: "Darčeky",
          fromNickname: "bob",
          items: [{ text: "Sviečka", categoryName: null }],
        },
      ],
    });

    await userEvent.click(screen.getByRole("button", { name: /Nákup/ }));

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.queryByText("Sviečka")).not.toBeInTheDocument();
  });

  it("does not toggle the preview when clicking Accept or Decline", async () => {
    const send = {
      id: "send-1",
      listName: "Nákup",
      fromNickname: "alice",
      items: [{ text: "Mlieko", categoryName: "Mliečne" }],
    };
    renderList({ sends: [send] });

    await userEvent.click(screen.getByRole("button", { name: "Prijať" }));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Odmietnuť" }));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("is not expandable when the invite has no items", () => {
    renderList({
      sends: [
        { id: "send-1", listName: "Nákup", fromNickname: "alice", items: [] },
      ],
    });

    expect(
      screen.queryByRole("button", { name: /Nákup/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Nákup")).toBeInTheDocument();
  });
});
