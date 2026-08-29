import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import IncomingListInvites from "./IncomingListInvites";

function renderList(props = {}) {
  const onAccept = vi.fn();
  const onDecline = vi.fn();
  const result = render(
    <ThemeProvider theme={theme}>
      <IncomingListInvites
        invites={[]}
        respondingId={null}
        onAccept={onAccept}
        onDecline={onDecline}
        {...props}
      />
    </ThemeProvider>,
  );
  return { ...result, onAccept, onDecline };
}

const invite = {
  id: "l1_b@x.com",
  listId: "l1",
  listName: "Nákup",
  fromNickname: "alica",
  toEmailKey: "b@x.com",
  status: "pending",
};

describe("IncomingListInvites", () => {
  it("renders nothing when there are no invites", () => {
    const { container } = renderList({ invites: [] });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a row and fires onAccept / onDecline", async () => {
    const { onAccept, onDecline } = renderList({ invites: [invite] });

    const fromText = screen.getByText(/alica/);
    expect(fromText).toBeInTheDocument();
    expect(fromText).toHaveTextContent("Nákup");

    await userEvent.click(screen.getByRole("button", { name: "Prijať" }));
    expect(onAccept).toHaveBeenCalledWith(invite);

    await userEvent.click(screen.getByRole("button", { name: "Odmietnuť" }));
    expect(onDecline).toHaveBeenCalledWith("l1_b@x.com");
  });
});
