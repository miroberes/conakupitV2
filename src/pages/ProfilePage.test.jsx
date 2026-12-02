import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "../i18n";
import { useAuth } from "../contexts/AuthContext";
import { useCatalog } from "../contexts/CatalogContext";
import { useLists } from "../contexts/ListsContext";
import theme from "../theme";
import ProfilePage from "./ProfilePage";

vi.mock("../contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../contexts/ListsContext", () => ({ useLists: vi.fn() }));
vi.mock("../contexts/CatalogContext", () => ({ useCatalog: vi.fn() }));
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useNavigate: vi.fn() };
});

let mockNavigate;
beforeEach(() => {
  mockNavigate = vi.fn();
  useNavigate.mockReturnValue(mockNavigate);
});

const baseAuth = {
  user: { uid: "u1", email: "bob@example.com" },
  profile: { email: "bob@example.com", nickname: "bob" },
  logout: vi.fn(),
  updateNickname: vi.fn(),
  deletionManifest: null,
  loadingDeletionManifest: false,
  loadDeletionManifest: vi.fn(),
  deletingAccount: false,
  deleteAccountError: null,
  deleteAccount: vi.fn(),
  cancelDeletion: vi.fn(),
};

const baseLists = {
  lists: {},
  items: {},
  itemsListId: null,
  currentListId: null,
  otherListsItems: {},
  restoreList: vi.fn(),
  loadingLists: false,
};

const baseCatalog = {
  categories: [],
  resolveOwnCategoryId: vi.fn(),
  loadingCatalog: false,
};

function renderPage(
  overrides = {},
  listsOverrides = {},
  catalogOverrides = {},
  routerProps = {},
) {
  useAuth.mockReturnValue({ ...baseAuth, ...overrides });
  useLists.mockReturnValue({ ...baseLists, ...listsOverrides });
  useCatalog.mockReturnValue({ ...baseCatalog, ...catalogOverrides });
  return render(
    <MemoryRouter {...routerProps}>
      <ThemeProvider theme={theme}>
        <ProfilePage />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("ProfilePage", () => {
  it("shows the account email", () => {
    renderPage();
    expect(screen.getByText("E-mail: bob@example.com")).toBeInTheDocument();
  });

  it("gives the logout button a subtle shadow", () => {
    renderPage();
    const logoutButton = screen.getByText("Odhlásiť");
    expect(logoutButton.parentElement).toHaveStyle({
      boxShadow: theme.shadowSm,
    });
  });

  it("loads the deletion manifest and shows a preview when Delete account is clicked", async () => {
    const loadDeletionManifest = vi.fn();
    renderPage({
      loadDeletionManifest,
      deletionManifest: {
        ownedLists: [{ id: "l1", listName: "Nákup" }],
        memberOnlyLists: [],
        ownCategories: [],
      },
    });

    await userEvent.type(
      screen.getByPlaceholderText("Zadajte heslo pre potvrdenie"),
      "secret",
    );
    await userEvent.click(screen.getByText("Vymazať účet"));

    expect(loadDeletionManifest).toHaveBeenCalled();
    expect(screen.getByText(/Nákup/)).toBeInTheDocument();
  });

  it("requires a password before the delete button is enabled, then calls deleteAccount with it", async () => {
    const deleteAccount = vi.fn();
    renderPage({
      deleteAccount,
      deletionManifest: {
        ownedLists: [],
        memberOnlyLists: [],
        ownCategories: [],
      },
    });

    const deleteButton = screen.getByText("Vymazať účet");
    expect(deleteButton).toBeDisabled();

    await userEvent.type(
      screen.getByPlaceholderText("Zadajte heslo pre potvrdenie"),
      "secret",
    );
    expect(deleteButton).not.toBeDisabled();

    await userEvent.click(deleteButton);

    const confirmButton = screen.getByText("Natrvalo vymazať môj účet");
    expect(confirmButton).not.toBeDisabled();

    await userEvent.click(confirmButton);
    expect(deleteAccount).toHaveBeenCalledWith("secret");
  });

  it("shows the resume-deletion view when accountDeletionRequestedAt is set and allDataDeleted is not", () => {
    renderPage({
      profile: { accountDeletionRequestedAt: 123 },
    });
    expect(screen.getByText("Pokračovať vo vymazávaní")).toBeInTheDocument();
  });

  it("loads and renders the deletion manifest in the resume view", () => {
    const loadDeletionManifest = vi.fn();
    renderPage({
      profile: { accountDeletionRequestedAt: 123 },
      loadDeletionManifest,
      deletionManifest: {
        ownedLists: [{ id: "l1", listName: "Nákup" }],
        memberOnlyLists: [],
        ownCategories: [],
      },
    });

    expect(loadDeletionManifest).toHaveBeenCalled();
    expect(screen.getByText(/Nákup/)).toBeInTheDocument();
  });

  it("shows a Retry label instead of Resume in the resume view once a deletion error is present", () => {
    renderPage({
      profile: { accountDeletionRequestedAt: 123 },
      deleteAccountError: "network down",
      deletionManifest: {
        ownedLists: [],
        memberOnlyLists: [],
        ownCategories: [],
      },
    });

    expect(screen.getByText("Skúsiť znova")).toBeInTheDocument();
    expect(
      screen.queryByText("Pokračovať vo vymazávaní"),
    ).not.toBeInTheDocument();
  });

  it("offers a cancel-deletion action in the resume view, which calls cancelDeletion", async () => {
    const cancelDeletion = vi.fn();
    renderPage({
      profile: { accountDeletionRequestedAt: 123 },
      cancelDeletion,
      deletionManifest: {
        ownedLists: [],
        memberOnlyLists: [],
        ownCategories: [],
      },
    });

    await userEvent.click(screen.getByText("Zrušiť vymazávanie účtu"));
    expect(cancelDeletion).toHaveBeenCalled();
  });

  it("does not offer a cancel-deletion action once allDataDeleted is set", () => {
    renderPage({
      profile: {
        accountDeletionRequestedAt: 123,
        allDataDeleted: true,
        dataDeletedAt: 123,
      },
    });

    expect(
      screen.queryByText("Zrušiť vymazávanie účtu"),
    ).not.toBeInTheDocument();
  });

  it("shows the allDataDeleted view with the deletion date, distinct from the generic resume view", () => {
    renderPage({
      profile: {
        accountDeletionRequestedAt: 123,
        allDataDeleted: true,
        dataDeletedAt: new Date(2026, 7, 8).getTime(),
      },
    });
    expect(screen.getByText("Vaše dáta boli vymazané")).toBeInTheDocument();
    expect(screen.getByText("Dokončiť vymazanie účtu")).toBeInTheDocument();
  });

  it("renders a real date, not 'Invalid Date', when dataDeletedAt is a Firestore Timestamp", () => {
    const deletedAtMs = new Date(2026, 7, 8).getTime();
    renderPage({
      profile: {
        accountDeletionRequestedAt: 123,
        allDataDeleted: true,
        dataDeletedAt: { toMillis: () => deletedAtMs },
      },
    });

    expect(screen.queryByText(/Invalid Date/)).not.toBeInTheDocument();
    expect(
      screen.getByText(new Date(deletedAtMs).toLocaleString(), {
        exact: false,
      }),
    ).toBeInTheDocument();
  });

  it("shows the deleteAccountError when present", () => {
    renderPage({ deleteAccountError: "niečo zlyhalo" });
    expect(screen.getByText("niečo zlyhalo")).toBeInTheDocument();
  });
});

describe("ProfilePage back-to-lists button", () => {
  const backLabel = "Späť na všetky zoznamy";

  it("renders a back button labelled like the open-list back control", () => {
    renderPage();
    expect(screen.getByRole("button", { name: backLabel })).toBeInTheDocument();
  });

  it("returns to the previous page when profile was opened from another in-app page", async () => {
    renderPage(
      {},
      {},
      {},
      {
        initialEntries: ["/list-editor", "/profile"],
        initialIndex: 1,
      },
    );
    await userEvent.click(screen.getByRole("button", { name: backLabel }));
    expect(mockNavigate).toHaveBeenCalledWith(-1);
  });

  it("falls back to the all-lists view when profile was opened directly (no in-app history)", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: backLabel }));
    expect(mockNavigate).toHaveBeenCalledWith("/list-editor");
  });
});

describe("ProfilePage nickname card", () => {
  it("shows the current nickname and a disabled save button until the value changes", () => {
    renderPage();

    expect(screen.getByText("Aktuálna prezývka: bob")).toBeInTheDocument();
    expect(screen.getByText("Uložiť prezývku")).toBeDisabled();
  });

  it('keeps the save button disabled at rest for an account mid-deletion with no nickname yet (regression: "" !== undefined used to render it enabled)', () => {
    renderPage({
      profile: { accountDeletionRequestedAt: 123 },
    });

    expect(screen.getByText("Uložiť prezývku")).toBeDisabled();
  });

  it("enables save once the nickname changes, and calls updateNickname with the new value", async () => {
    const updateNickname = vi.fn().mockResolvedValue();
    renderPage({ updateNickname });

    const input = screen.getByPlaceholderText("Prezývka");
    await userEvent.clear(input);
    await userEvent.type(input, "bobik");
    expect(screen.getByText("Uložiť prezývku")).toBeEnabled();

    await userEvent.click(screen.getByText("Uložiť prezývku"));

    expect(updateNickname).toHaveBeenCalledWith("bobik");
  });

  it("shows the error message when updateNickname rejects", async () => {
    const updateNickname = vi
      .fn()
      .mockRejectedValue(new Error("Táto prezývka je už obsadená."));
    renderPage({ updateNickname });

    const input = screen.getByPlaceholderText("Prezývka");
    await userEvent.clear(input);
    await userEvent.type(input, "alice");
    await userEvent.click(screen.getByText("Uložiť prezývku"));

    expect(
      await screen.findByText("Táto prezývka je už obsadená."),
    ).toBeInTheDocument();
  });
});

describe("ProfilePage backup & restore card", () => {
  it("exports the current user's backup as a downloaded JSON file", async () => {
    const createObjectURL = vi.fn(() => "blob:mock-url");
    const revokeObjectURL = vi.fn();
    global.URL.createObjectURL = createObjectURL;
    global.URL.revokeObjectURL = revokeObjectURL;
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    renderPage(
      {},
      {
        lists: {
          "list-1": { listName: "Nákup", ownerId: "u1", listSlug: "nakup" },
        },
        items: {
          "item-1": { listItemText: "Mlieko", listItemDone: true },
        },
        currentListId: "list-1",
        itemsListId: "list-1",
      },
      {
        categories: [
          { id: "cat-1", name: "Pekáreň", isSystem: false, createdBy: "u1" },
        ],
      },
    );

    await userEvent.click(screen.getByText("Stiahnuť zálohu"));

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blobArg = createObjectURL.mock.calls[0][0];
    const payload = JSON.parse(await blobArg.text());
    expect(payload).toMatchObject({
      version: 1,
      categories: ["Pekáreň"],
      lists: [
        {
          listName: "Nákup",
          items: [{ text: "Mlieko", categoryName: null, done: true }],
        },
      ],
    });
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");

    clickSpy.mockRestore();
  });

  it("disables the export button while lists are still loading", () => {
    renderPage({}, { loadingLists: true });

    expect(screen.getByText("Stiahnuť zálohu")).toBeDisabled();
  });

  it("disables the export button while the catalog is still loading", () => {
    renderPage({}, {}, { loadingCatalog: true });

    expect(screen.getByText("Stiahnuť zálohu")).toBeDisabled();
  });

  it("disables the export button when an owned list's items haven't arrived in otherListsItems yet", () => {
    renderPage(
      {},
      {
        lists: {
          "list-1": { listName: "Nákup", ownerId: "u1", listSlug: "nakup" },
        },
        otherListsItems: {},
        currentListId: null,
        itemsListId: null,
      },
    );

    expect(screen.getByText("Stiahnuť zálohu")).toBeDisabled();
  });

  it("enables the export button once lists, catalog, and every owned list's items have loaded", () => {
    renderPage(
      {},
      {
        lists: {
          "list-1": { listName: "Nákup", ownerId: "u1", listSlug: "nakup" },
        },
        otherListsItems: { "list-1": {} },
        currentListId: null,
        itemsListId: null,
        loadingLists: false,
      },
      { loadingCatalog: false },
    );

    expect(screen.getByText("Stiahnuť zálohu")).not.toBeDisabled();
  });

  it("shows the invalid-file error when the selected file fails to parse", async () => {
    renderPage();
    const file = new File(["not json"], "backup.json", {
      type: "application/json",
    });
    const input = document.querySelector('input[type="file"]');
    await userEvent.upload(input, file);
    await userEvent.click(screen.getByText("Obnoviť zo zálohy"));

    expect(
      await screen.findByText("Vybraný súbor nie je platná záloha."),
    ).toBeInTheDocument();
  });

  it("resolves each distinct category name once, computes a collision-safe slug, restores the list, and shows the success summary", async () => {
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-mliecne");
    const restoreList = vi.fn().mockResolvedValue();
    renderPage(
      {},
      {
        lists: {
          "list-1": { listName: "Nákup", ownerId: "u1", listSlug: "nakup" },
        },
        restoreList,
      },
      { resolveOwnCategoryId },
    );

    const payload = {
      version: 1,
      exportedAt: "2026-08-20T00:00:00.000Z",
      categories: ["Mliečne"],
      lists: [
        {
          listName: "Nákup",
          items: [
            { text: "Mlieko", categoryName: "Mliečne", done: true },
            { text: "Maslo", categoryName: "Mliečne", done: false },
          ],
        },
      ],
    };
    const file = new File([JSON.stringify(payload)], "backup.json", {
      type: "application/json",
    });
    const input = document.querySelector('input[type="file"]');
    await userEvent.upload(input, file);
    await userEvent.click(screen.getByText("Obnoviť zo zálohy"));

    expect(
      await screen.findByText(
        "Obnovené — zoznamy: 1, položky: 2, kategórie: 1.",
      ),
    ).toBeInTheDocument();

    expect(resolveOwnCategoryId).toHaveBeenCalledTimes(1);
    expect(resolveOwnCategoryId).toHaveBeenCalledWith("Mliečne");
    expect(restoreList).toHaveBeenCalledWith(
      "Nákup",
      "nakup-2",
      [
        { text: "Mlieko", categoryId: "cat-mliecne", done: true },
        { text: "Maslo", categoryId: "cat-mliecne", done: false },
      ],
      undefined,
    );
  });

  describe("restoring counter lists", () => {
    async function restoreFrom(list) {
      const restoreList = vi.fn().mockResolvedValue();
      renderPage(
        {},
        { lists: {}, restoreList },
        { resolveOwnCategoryId: vi.fn().mockResolvedValue("cat") },
      );
      const payload = {
        version: 1,
        exportedAt: "2026-08-20T00:00:00.000Z",
        categories: [],
        lists: [list],
      };
      const file = new File([JSON.stringify(payload)], "backup.json", {
        type: "application/json",
      });
      await userEvent.upload(
        document.querySelector('input[type="file"]'),
        file,
      );
      await userEvent.click(screen.getByText("Obnoviť zo zálohy"));
      await screen.findByText(/^Obnovené/);
      return restoreList;
    }

    it("passes the list type and each item's dose history through", async () => {
      const restoreList = await restoreFrom({
        listName: "Vitamíny",
        listType: "counter",
        items: [
          {
            text: "Vitamín D",
            done: false,
            history: { "2026-11-28": 2, "2026-11-29": 1 },
          },
        ],
      });

      expect(restoreList).toHaveBeenCalledWith(
        "Vitamíny",
        "vitaminy",
        [
          {
            text: "Vitamín D",
            categoryId: null,
            done: false,
            history: { "2026-11-28": 2, "2026-11-29": 1 },
          },
        ],
        "counter",
      );
    });

    it("restores a supplement's category along with its history", async () => {
      const restoreList = await restoreFrom({
        listName: "Vitamíny",
        listType: "counter",
        items: [
          {
            text: "Vitamín D",
            categoryName: "Vitamíny",
            done: false,
            history: { "2026-11-29": 1 },
          },
          { text: "Horčík", categoryName: null, done: false },
        ],
      });

      const [categorised, plain] = restoreList.mock.calls[0][2];
      expect(categorised).toMatchObject({
        text: "Vitamín D",
        categoryId: "cat",
        history: { "2026-11-29": 1 },
      });
      expect(plain.categoryId).toBeNull();
    });

    it("drops malformed history entries from a hand-edited or corrupt file", async () => {
      const restoreList = await restoreFrom({
        listName: "Vitamíny",
        listType: "counter",
        items: [
          {
            text: "Vitamín D",
            done: false,
            history: {
              "2026-11-29": 3,
              "not-a-date": 9,
              "2026-02-30": 1,
              "2026-11-28": -4,
              "2026-11-27": "7",
            },
          },
        ],
      });

      expect(restoreList.mock.calls[0][2][0].history).toEqual({
        "2026-11-29": 3,
      });
    });

    it("carries a pre-history running count from an older backup over as today's count", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(2026, 10, 29, 12, 0, 0));
      try {
        const restoreList = await restoreFrom({
          listName: "Vitamíny",
          listType: "counter",
          items: [{ text: "Vitamín D", done: false, count: 5 }],
        });

        expect(restoreList.mock.calls[0][2][0].history).toEqual({
          "2026-11-29": 5,
        });
      } finally {
        vi.useRealTimers();
      }
    });

    it("never gives shopping-list items a history, even if the file has one", async () => {
      const restoreList = await restoreFrom({
        listName: "Nákup",
        items: [{ text: "Mlieko", done: false, history: { "2026-11-29": 3 } }],
      });

      expect(restoreList.mock.calls[0][2][0]).not.toHaveProperty("history");
      expect(restoreList.mock.calls[0][3]).toBeUndefined();
    });
  });

  it("resets the file input after a successful restore, so the same file can be re-selected", async () => {
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-mliecne");
    const restoreList = vi.fn().mockResolvedValue();
    renderPage(
      {},
      {
        lists: {
          "list-1": { listName: "Nákup", ownerId: "u1", listSlug: "nakup" },
        },
        restoreList,
      },
      { resolveOwnCategoryId },
    );

    const payload = {
      version: 1,
      exportedAt: "2026-08-20T00:00:00.000Z",
      categories: ["Mliečne"],
      lists: [
        {
          listName: "Nákup",
          items: [{ text: "Mlieko", categoryName: "Mliečne", done: true }],
        },
      ],
    };
    const file = new File([JSON.stringify(payload)], "backup.json", {
      type: "application/json",
    });
    const firstInput = document.querySelector('input[type="file"]');
    await userEvent.upload(firstInput, file);
    await userEvent.click(screen.getByText("Obnoviť zo zálohy"));

    await screen.findByText(/Obnovené —/);
    expect(screen.getByText("Obnoviť zo zálohy")).toBeDisabled();

    // The input DOM node itself is remounted (new key) after a successful
    // restore, so it must be re-queried rather than reused.
    const secondInput = document.querySelector('input[type="file"]');
    const secondFile = new File([JSON.stringify(payload)], "backup.json", {
      type: "application/json",
    });
    await userEvent.upload(secondInput, secondFile);

    expect(screen.getByText("Obnoviť zo zálohy")).not.toBeDisabled();
  });

  it("disambiguates two same-file lists sharing a listName even with no pre-existing collision in lists state", async () => {
    const restoreList = vi.fn().mockResolvedValue();
    renderPage(
      {},
      {
        lists: {},
        restoreList,
      },
    );

    const payload = {
      version: 1,
      exportedAt: "2026-08-20T00:00:00.000Z",
      categories: [],
      lists: [
        { listName: "Nákup", items: [] },
        { listName: "Nákup", items: [] },
      ],
    };
    const file = new File([JSON.stringify(payload)], "backup.json", {
      type: "application/json",
    });
    const input = document.querySelector('input[type="file"]');
    await userEvent.upload(input, file);
    await userEvent.click(screen.getByText("Obnoviť zo zálohy"));

    await screen.findByText(/Obnovené —/);

    expect(restoreList).toHaveBeenCalledTimes(2);
    expect(restoreList).toHaveBeenNthCalledWith(
      1,
      "Nákup",
      "nakup",
      [],
      undefined,
    );
    expect(restoreList).toHaveBeenNthCalledWith(
      2,
      "Nákup",
      "nakup-2",
      [],
      undefined,
    );
  });

  it("counts categories resolved from item categoryName not present in payload.categories (e.g. a system category)", async () => {
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-x");
    const restoreList = vi.fn().mockResolvedValue();
    renderPage(
      {},
      {
        lists: {},
        restoreList,
      },
      { resolveOwnCategoryId },
    );

    const payload = {
      version: 1,
      exportedAt: "2026-08-20T00:00:00.000Z",
      categories: ["Mliečne"],
      lists: [
        {
          listName: "Nákup",
          items: [
            { text: "Mlieko", categoryName: "Mliečne", done: true },
            { text: "Chlieb", categoryName: "Pečivo", done: false },
          ],
        },
      ],
    };
    const file = new File([JSON.stringify(payload)], "backup.json", {
      type: "application/json",
    });
    const input = document.querySelector('input[type="file"]');
    await userEvent.upload(input, file);
    await userEvent.click(screen.getByText("Obnoviť zo zálohy"));

    expect(
      await screen.findByText(
        "Obnovené — zoznamy: 1, položky: 2, kategórie: 2.",
      ),
    ).toBeInTheDocument();
  });

  it("shows the generic restore-failed error (not invalid-file) when a later step like resolveOwnCategoryId throws", async () => {
    const resolveOwnCategoryId = vi
      .fn()
      .mockRejectedValue(new Error("permission denied"));
    renderPage({}, { lists: {} }, { resolveOwnCategoryId });

    const payload = {
      version: 1,
      exportedAt: "2026-08-20T00:00:00.000Z",
      categories: ["Mliečne"],
      lists: [
        {
          listName: "Nákup",
          items: [{ text: "Mlieko", categoryName: "Mliečne", done: true }],
        },
      ],
    };
    const file = new File([JSON.stringify(payload)], "backup.json", {
      type: "application/json",
    });
    const input = document.querySelector('input[type="file"]');
    await userEvent.upload(input, file);
    await userEvent.click(screen.getByText("Obnoviť zo zálohy"));

    expect(
      await screen.findByText("Obnovenie zo zálohy zlyhalo. Skúste to znova."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Vybraný súbor nie je platná záloha."),
    ).not.toBeInTheDocument();
  });
});
