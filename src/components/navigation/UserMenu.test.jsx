import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import "../../i18n";
import UserMenu from "./UserMenu";

const USER = { email: "alice@example.com" };

function renderUserMenu() {
  return render(
    <MemoryRouter>
      <UserMenu user={USER} close={() => {}} />
    </MemoryRouter>,
  );
}

describe("UserMenu", () => {
  it("shows the translated logout option after opening the dropdown", async () => {
    renderUserMenu();

    await userEvent.click(screen.getByText("alice"));

    expect(screen.getAllByText("Odhlásiť").length).toBeGreaterThan(0);
  });
});
