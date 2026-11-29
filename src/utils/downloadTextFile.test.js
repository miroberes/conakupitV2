import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadTextFile } from "./downloadTextFile";

describe("downloadTextFile", () => {
  let createObjectURL;
  let revokeObjectURL;
  let clickedLinks;

  beforeEach(() => {
    createObjectURL = vi.fn(() => "blob:mock-url");
    revokeObjectURL = vi.fn();
    global.URL.createObjectURL = createObjectURL;
    global.URL.revokeObjectURL = revokeObjectURL;
    clickedLinks = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      function click() {
        clickedLinks.push({
          href: this.href,
          download: this.download,
          attached: document.body.contains(this),
        });
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("downloads the text as a UTF-8 plain-text file with the given name", async () => {
    downloadTextFile("vitaminy.txt", "Horčík\n");

    expect(clickedLinks).toEqual([
      { href: "blob:mock-url", download: "vitaminy.txt", attached: true },
    ]);
    const blob = createObjectURL.mock.calls[0][0];
    expect(blob.type).toBe("text/plain;charset=utf-8");
    // diacritics survive: the blob holds the exact UTF-8 text
    expect(await blob.text()).toBe("Horčík\n");
  });

  it("cleans up after itself: the link is removed and the object URL is released", () => {
    downloadTextFile("a.txt", "x");

    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");
    expect(document.querySelector("a[download]")).toBeNull();
  });
});
