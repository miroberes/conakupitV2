import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "../../i18n";
import Spinner from "./Spinner";

describe("Spinner", () => {
  it("renders the translated loading alt text", () => {
    render(<Spinner />);
    expect(screen.getByAltText("Loading...")).toBeInTheDocument();
  });
});
