import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "../../i18n";
import Footer from "./Footer";

describe("Footer", () => {
  it("renders the version prefixed with 'ver.'", () => {
    render(<Footer />);
    expect(screen.getByText(/^ver\. /)).toBeInTheDocument();
  });
});
