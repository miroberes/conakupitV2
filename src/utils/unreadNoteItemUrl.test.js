import { describe, expect, it } from "vitest";
import unreadNoteItemUrl from "./unreadNoteItemUrl";

describe("unreadNoteItemUrl", () => {
  it("builds a list-editor path with the item id as an openNotes query param", () => {
    expect(
      unreadNoteItemUrl({
        ownerId: "user-1",
        listSlug: "nakup",
        itemId: "item-1",
      }),
    ).toBe("/list-editor/user-1/nakup?openNotes=item-1");
  });
});
