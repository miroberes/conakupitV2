import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import {
  createCategory,
  deleteCatalogItem,
  deleteCategory,
  moveCatalogItemToCategory,
  renameCategory,
  saveToCatalog,
  subscribeToCatalog,
  subscribeToCategories,
  updateCatalogItem,
} from "../services/catalog";
import { useAuth } from "./AuthContext";
import { CatalogProvider, useCatalog } from "./CatalogContext";

vi.mock("./AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../services/catalog", () => ({
  subscribeToCatalog: vi.fn(),
  subscribeToCategories: vi.fn(),
  saveToCatalog: vi.fn(),
  updateCatalogItem: vi.fn(),
  createCategory: vi.fn(),
  renameCategory: vi.fn(),
  deleteCategory: vi.fn(),
  deleteCatalogItem: vi.fn(),
  moveCatalogItemToCategory: vi.fn(),
}));

let latestItemsOnNext;
let latestCategoriesOnNext;

beforeEach(() => {
  latestItemsOnNext = null;
  latestCategoriesOnNext = null;
  useAuth.mockReset();
  useAuth.mockReturnValue({
    user: { uid: "test-uid" },
    isAdmin: false,
  });
  subscribeToCatalog.mockReset();
  subscribeToCatalog.mockImplementation((categoryIds, onNext) => {
    latestItemsOnNext = onNext;
    return () => {};
  });
  subscribeToCategories.mockReset();
  subscribeToCategories.mockImplementation((uid, listMateUids, onNext) => {
    latestCategoriesOnNext = onNext;
    return () => {};
  });
  saveToCatalog.mockReset();
  updateCatalogItem.mockReset();
  createCategory.mockReset();
  renameCategory.mockReset();
  deleteCategory.mockReset();
  deleteCatalogItem.mockReset();
  moveCatalogItemToCategory.mockReset();
});

function emitCatalog(items) {
  act(() => {
    latestItemsOnNext(items);
  });
}

function emitCategories(categories) {
  act(() => {
    latestCategoriesOnNext(categories);
  });
}

function IsInCatalogProbe({ text }) {
  const { isInCatalog } = useCatalog();
  return <span data-testid="result">{String(isInCatalog(text))}</span>;
}

function renderIsInCatalog(text) {
  render(
    <CatalogProvider>
      <IsInCatalogProbe text={text} />
    </CatalogProvider>,
  );
  emitCategories([]);
  emitCatalog([
    { id: "1", text: "Mlieko", categoryId: "cat-1" },
    { id: "2", text: "Chlieb", categoryId: "cat-2" },
  ]);
}

describe("CatalogContext isInCatalog", () => {
  it("returns true for an exact match", () => {
    renderIsInCatalog("Mlieko");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns true for a case-insensitive match", () => {
    renderIsInCatalog("mlieko");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns true for a whitespace-trimmed match", () => {
    renderIsInCatalog("  Mlieko  ");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns false when there is no match", () => {
    renderIsInCatalog("Maslo");
    expect(screen.getByTestId("result")).toHaveTextContent("false");
  });
});

function SaveProbe() {
  const { saveToCatalog: contextSaveToCatalog, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const categoryId = await contextSaveToCatalog("Maslo", "Mliečne");
          setResult(categoryId);
        }}
      >
        save
      </button>
      <span data-testid="result">{result ?? "null"}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

function renderSaveProbe(categories) {
  render(
    <CatalogProvider>
      <SaveProbe />
    </CatalogProvider>,
  );
  emitCategories(categories);
  emitCatalog([]);
}

describe("CatalogContext saveToCatalog", () => {
  it("reuses an existing manageable category matched by name and returns the resolved category id", async () => {
    saveToCatalog.mockResolvedValueOnce();
    renderSaveProbe([
      { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    ]);

    await userEvent.click(screen.getByText("save"));

    expect(createCategory).not.toHaveBeenCalled();
    expect(saveToCatalog).toHaveBeenCalledWith("Maslo", "cat-1", "test-uid");
    expect(screen.getByTestId("result")).toHaveTextContent("cat-1");
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });

  it("ignores a same-named category the user cannot manage and creates a new one instead", async () => {
    createCategory.mockResolvedValueOnce("cat-new");
    saveToCatalog.mockResolvedValueOnce();
    renderSaveProbe([
      {
        id: "cat-1",
        name: "Mliečne",
        createdBy: "someone-else",
        isSystem: false,
      },
    ]);

    await userEvent.click(screen.getByText("save"));

    expect(createCategory).toHaveBeenCalledWith("Mliečne", "test-uid", false);
    expect(saveToCatalog).toHaveBeenCalledWith("Maslo", "cat-new", "test-uid");
  });

  it("creates a new category when no name match exists, then saves the item", async () => {
    createCategory.mockResolvedValueOnce("cat-new");
    saveToCatalog.mockResolvedValueOnce();
    renderSaveProbe([]);

    await userEvent.click(screen.getByText("save"));

    expect(createCategory).toHaveBeenCalledWith("Mliečne", "test-uid", false);
    expect(saveToCatalog).toHaveBeenCalledWith("Maslo", "cat-new", "test-uid");
  });

  it("returns null and surfaces the error message on failure", async () => {
    saveToCatalog.mockRejectedValueOnce(new Error("network down"));
    renderSaveProbe([
      { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    ]);

    await userEvent.click(screen.getByText("save"));

    expect(screen.getByTestId("result")).toHaveTextContent("null");
    expect(screen.getByTestId("error")).toHaveTextContent("network down");
  });
});

function MoveCatalogItemProbe() {
  const { moveCatalogItemToCategory: contextMove, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const success = await contextMove("item-1", "cat-1");
          setResult(success);
        }}
      >
        move
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext moveCatalogItemToCategory", () => {
  it("calls the service with the given catalog item id and category id", async () => {
    moveCatalogItemToCategory.mockResolvedValueOnce();
    render(
      <CatalogProvider>
        <MoveCatalogItemProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("move"));

    expect(moveCatalogItemToCategory).toHaveBeenCalledWith("item-1", "cat-1");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns false and surfaces the error message on failure", async () => {
    moveCatalogItemToCategory.mockRejectedValueOnce(
      new Error("permission denied"),
    );
    render(
      <CatalogProvider>
        <MoveCatalogItemProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("move"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("permission denied");
  });
});

function UpdateProbe() {
  const { updateCatalogItem: contextUpdate, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const success = await contextUpdate("1", { text: "Maslo" });
          setResult(success);
        }}
      >
        update
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext updateCatalogItem", () => {
  it("calls the service and returns true on success", async () => {
    updateCatalogItem.mockResolvedValueOnce();
    render(
      <CatalogProvider>
        <UpdateProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("update"));

    expect(updateCatalogItem).toHaveBeenCalledWith("1", { text: "Maslo" });
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns false and surfaces the error message on failure", async () => {
    updateCatalogItem.mockRejectedValueOnce(new Error("permission denied"));
    render(
      <CatalogProvider>
        <UpdateProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("update"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("permission denied");
  });
});

function DeleteProbe() {
  const { deleteCatalogItem: contextDelete, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const success = await contextDelete("1");
          setResult(success);
        }}
      >
        delete
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext deleteCatalogItem", () => {
  it("calls the service and returns true on success", async () => {
    deleteCatalogItem.mockResolvedValueOnce();
    render(
      <CatalogProvider>
        <DeleteProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("delete"));

    expect(deleteCatalogItem).toHaveBeenCalledWith("1");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns false and surfaces the error message on failure", async () => {
    deleteCatalogItem.mockRejectedValueOnce(new Error("permission denied"));
    render(
      <CatalogProvider>
        <DeleteProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("delete"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("permission denied");
  });
});

function ManageItemProbe({ item }) {
  const { canManageCatalogItem } = useCatalog();
  return <span data-testid="result">{String(canManageCatalogItem(item))}</span>;
}

describe("CatalogContext canManageCatalogItem", () => {
  it("is true for an item the current user created", () => {
    render(
      <CatalogProvider>
        <ManageItemProbe item={{ createdBy: "test-uid" }} />
      </CatalogProvider>,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("is false for another user's item when not an admin", () => {
    render(
      <CatalogProvider>
        <ManageItemProbe item={{ createdBy: "someone-else" }} />
      </CatalogProvider>,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("false");
  });

  it("is true for another user's item when the current user is an admin", () => {
    useAuth.mockReturnValue({
      user: { uid: "test-uid" },
      isAdmin: true,
    });
    render(
      <CatalogProvider>
        <ManageItemProbe item={{ createdBy: "someone-else" }} />
      </CatalogProvider>,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });
});

function ManageCategoryProbe({ category }) {
  const { canManageCategory } = useCatalog();
  return (
    <span data-testid="result">{String(canManageCategory(category))}</span>
  );
}

describe("CatalogContext canManageCategory", () => {
  it("is true for the user's own non-system category", () => {
    render(
      <CatalogProvider>
        <ManageCategoryProbe
          category={{ createdBy: "test-uid", isSystem: false }}
        />
      </CatalogProvider>,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("is false for another user's category when not an admin", () => {
    render(
      <CatalogProvider>
        <ManageCategoryProbe
          category={{ createdBy: "someone-else", isSystem: false }}
        />
      </CatalogProvider>,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("false");
  });

  it("is false for the user's own category if it is a system category", () => {
    render(
      <CatalogProvider>
        <ManageCategoryProbe
          category={{ createdBy: "test-uid", isSystem: true }}
        />
      </CatalogProvider>,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("false");
  });

  it("is true for a system category when the current user is an admin", () => {
    useAuth.mockReturnValue({
      user: { uid: "test-uid" },
      isAdmin: true,
    });
    render(
      <CatalogProvider>
        <ManageCategoryProbe
          category={{ createdBy: "someone-else", isSystem: true }}
        />
      </CatalogProvider>,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });
});

function CreateCategoryProbe() {
  const { createCategory: contextCreateCategory, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const success = await contextCreateCategory("Ovocie", true);
          setResult(success);
        }}
      >
        create
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext createCategory", () => {
  it("forces isSystem to false for a non-admin even if requested", async () => {
    createCategory.mockResolvedValueOnce("cat-new");
    render(
      <CatalogProvider>
        <CreateCategoryProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("create"));

    expect(createCategory).toHaveBeenCalledWith("Ovocie", "test-uid", false);
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("honors isSystem true when the current user is an admin", async () => {
    useAuth.mockReturnValue({
      user: { uid: "test-uid" },
      isAdmin: true,
    });
    createCategory.mockResolvedValueOnce("cat-new");
    render(
      <CatalogProvider>
        <CreateCategoryProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("create"));

    expect(createCategory).toHaveBeenCalledWith("Ovocie", "test-uid", true);
  });

  it("returns false and surfaces the error message on failure", async () => {
    createCategory.mockRejectedValueOnce(new Error("permission denied"));
    render(
      <CatalogProvider>
        <CreateCategoryProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("create"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("permission denied");
  });
});

function RenameCategoryProbe() {
  const { renameCategory: contextRenameCategory, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const success = await contextRenameCategory("cat-1", "Chladené");
          setResult(success);
        }}
      >
        rename
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext renameCategory", () => {
  it("calls the service with the category id and new name, returning true on success", async () => {
    renameCategory.mockResolvedValueOnce();
    render(
      <CatalogProvider>
        <RenameCategoryProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("rename"));

    expect(renameCategory).toHaveBeenCalledWith("cat-1", "Chladené");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns false and surfaces the error message on failure", async () => {
    renameCategory.mockRejectedValueOnce(new Error("permission denied"));
    render(
      <CatalogProvider>
        <RenameCategoryProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("rename"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("permission denied");
  });
});

function DeleteCategoryProbe() {
  const { deleteCategory: contextDeleteCategory, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const success = await contextDeleteCategory("cat-1");
          setResult(success);
        }}
      >
        delete-category
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext deleteCategory", () => {
  it("cascades to only the items in that category and returns true on success", async () => {
    deleteCategory.mockResolvedValueOnce();
    render(
      <CatalogProvider>
        <DeleteCategoryProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([
      { id: "1", text: "Mlieko", categoryId: "cat-1" },
      { id: "2", text: "Jogurt", categoryId: "cat-1" },
      { id: "3", text: "Chlieb", categoryId: "cat-2" },
    ]);

    await userEvent.click(screen.getByText("delete-category"));

    expect(deleteCategory).toHaveBeenCalledWith("cat-1", ["1", "2"]);
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns false and surfaces the error message on failure", async () => {
    deleteCategory.mockRejectedValueOnce(new Error("permission denied"));
    render(
      <CatalogProvider>
        <DeleteCategoryProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("delete-category"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("permission denied");
  });
});

function CanDeleteCategoryProbe() {
  const { canDeleteCategory, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={() => setResult(canDeleteCategory("cat-1"))}
      >
        can-delete-category
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext canDeleteCategory", () => {
  it("returns true and sets no error when the category has no items", async () => {
    render(
      <CatalogProvider>
        <CanDeleteCategoryProbe />
      </CatalogProvider>,
    );
    emitCategories([{ id: "cat-1", name: "Mliečne" }]);
    emitCatalog([{ id: "1", text: "Chlieb", categoryId: "cat-2" }]);

    await userEvent.click(screen.getByText("can-delete-category"));

    expect(screen.getByTestId("result")).toHaveTextContent("true");
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });

  it("returns false and sets an error naming the category when it still has items", async () => {
    render(
      <CatalogProvider>
        <CanDeleteCategoryProbe />
      </CatalogProvider>,
    );
    emitCategories([{ id: "cat-1", name: "Mliečne" }]);
    emitCatalog([{ id: "1", text: "Mlieko", categoryId: "cat-1" }]);

    await userEvent.click(screen.getByText("can-delete-category"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("Mliečne");
  });
});

function AddItemToCategoryProbe() {
  const { addItemToCategory, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const success = await addItemToCategory("cat-1", "Maslo");
          setResult(success);
        }}
      >
        add-item
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext addItemToCategory", () => {
  it("saves the item under the given category id and current user, returning true", async () => {
    saveToCatalog.mockResolvedValueOnce();
    render(
      <CatalogProvider>
        <AddItemToCategoryProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("add-item"));

    expect(saveToCatalog).toHaveBeenCalledWith("Maslo", "cat-1", "test-uid");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns false and surfaces the error message on failure", async () => {
    saveToCatalog.mockRejectedValueOnce(new Error("permission denied"));
    render(
      <CatalogProvider>
        <AddItemToCategoryProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("add-item"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("permission denied");
  });
});

function ResolveOwnCategoryIdProbe() {
  const { resolveOwnCategoryId, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => setResult(await resolveOwnCategoryId("Mliečne"))}
      >
        resolve-own
      </button>
      <span data-testid="result">{result ?? "null"}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext resolveOwnCategoryId", () => {
  it("reuses the user's own category matched by name", async () => {
    render(
      <CatalogProvider>
        <ResolveOwnCategoryIdProbe />
      </CatalogProvider>,
    );
    emitCategories([
      { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    ]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("resolve-own"));

    expect(createCategory).not.toHaveBeenCalled();
    expect(screen.getByTestId("result")).toHaveTextContent("cat-1");
  });

  it("forks a new own category when the name only matches a system category", async () => {
    createCategory.mockResolvedValueOnce("cat-new");
    render(
      <CatalogProvider>
        <ResolveOwnCategoryIdProbe />
      </CatalogProvider>,
    );
    emitCategories([
      {
        id: "cat-sys",
        name: "Mliečne",
        createdBy: "admin-uid",
        isSystem: true,
      },
    ]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("resolve-own"));

    expect(createCategory).toHaveBeenCalledWith("Mliečne", "test-uid", false);
    expect(screen.getByTestId("result")).toHaveTextContent("cat-new");
  });

  it("forks a new own category for an admin too, even when the name matches a system category (#200)", async () => {
    useAuth.mockReturnValue({ user: { uid: "admin-uid" }, isAdmin: true });
    createCategory.mockResolvedValueOnce("cat-new-admin");
    render(
      <CatalogProvider>
        <ResolveOwnCategoryIdProbe />
      </CatalogProvider>,
    );
    emitCategories([
      {
        id: "cat-sys",
        name: "Mliečne",
        createdBy: "admin-uid",
        isSystem: true,
      },
    ]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("resolve-own"));

    expect(createCategory).toHaveBeenCalledWith(
      "Mliečne",
      "admin-uid",
      false,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("cat-new-admin");
  });

  it("returns null and surfaces the error message when creating the category fails", async () => {
    createCategory.mockRejectedValueOnce(new Error("permission denied"));
    render(
      <CatalogProvider>
        <ResolveOwnCategoryIdProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("resolve-own"));

    expect(screen.getByTestId("result")).toHaveTextContent("null");
    expect(screen.getByTestId("error")).toHaveTextContent("permission denied");
  });

  it("reuses the user's own category when the typed name differs only by diacritics", async () => {
    render(
      <CatalogProvider>
        <ResolveOwnCategoryIdNameProbe />
      </CatalogProvider>,
    );
    emitCategories([
      { id: "cat-1", name: "Čaj", createdBy: "test-uid", isSystem: false },
    ]);
    emitCatalog([]);

    await userEvent.type(screen.getByRole("textbox"), "caj");
    await userEvent.click(screen.getByText("resolve-own"));

    expect(createCategory).not.toHaveBeenCalled();
    expect(screen.getByTestId("result")).toHaveTextContent("cat-1");
  });
});

function ResolveCategoryIdProbe() {
  const { resolveCategoryId, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => setResult(await resolveCategoryId("Mliečne"))}
      >
        resolve
      </button>
      <span data-testid="result">{result ?? "null"}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext resolveCategoryId", () => {
  it("reuses a system category matched by name without creating anything", async () => {
    render(
      <CatalogProvider>
        <ResolveCategoryIdProbe />
      </CatalogProvider>,
    );
    emitCategories([
      {
        id: "cat-sys",
        name: "Mliečne",
        createdBy: "admin-uid",
        isSystem: true,
      },
    ]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("resolve"));

    expect(createCategory).not.toHaveBeenCalled();
    expect(screen.getByTestId("result")).toHaveTextContent("cat-sys");
  });

  it("reuses the user's own category matched by name", async () => {
    render(
      <CatalogProvider>
        <ResolveCategoryIdProbe />
      </CatalogProvider>,
    );
    emitCategories([
      { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    ]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("resolve"));

    expect(createCategory).not.toHaveBeenCalled();
    expect(screen.getByTestId("result")).toHaveTextContent("cat-1");
  });

  it("creates a new own category when the name matches nothing at all", async () => {
    createCategory.mockResolvedValueOnce("cat-new");
    render(
      <CatalogProvider>
        <ResolveCategoryIdProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("resolve"));

    expect(createCategory).toHaveBeenCalledWith("Mliečne", "test-uid", false);
    expect(screen.getByTestId("result")).toHaveTextContent("cat-new");
  });

  it("does not resolve to a listmate's category id even when the name matches, creating a new own category instead", async () => {
    createCategory.mockResolvedValueOnce("cat-new");
    render(
      <CatalogProvider>
        <ResolveCategoryIdProbe />
      </CatalogProvider>,
    );
    emitCategories([
      {
        id: "cat-mate",
        name: "Mliečne",
        createdBy: "mate-uid",
        isSystem: false,
      },
    ]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("resolve"));

    expect(createCategory).toHaveBeenCalledWith("Mliečne", "test-uid", false);
    expect(screen.getByTestId("result")).toHaveTextContent("cat-new");
    expect(screen.getByTestId("result")).not.toHaveTextContent("cat-mate");
  });

  it("returns null and surfaces the error message when creating the category fails", async () => {
    createCategory.mockRejectedValueOnce(new Error("permission denied"));
    render(
      <CatalogProvider>
        <ResolveCategoryIdProbe />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([]);

    await userEvent.click(screen.getByText("resolve"));

    expect(screen.getByTestId("result")).toHaveTextContent("null");
    expect(screen.getByTestId("error")).toHaveTextContent("permission denied");
  });
});

const RESERVED_NAME_VARIANTS = [
  "Nezaradené",
  "nezaradene",
  "  NEZARADENÉ  ",
  "Uncategorized",
  "uncategorized",
];

function ResolveOwnCategoryIdNameProbe() {
  const { resolveOwnCategoryId, catalogError } = useCatalog();
  const [name, setName] = useState("");
  const [result, setResult] = useState(null);
  return (
    <div>
      <input value={name} onChange={(e) => setName(e.target.value)} />
      <button
        type="button"
        onClick={async () => setResult(await resolveOwnCategoryId(name))}
      >
        resolve-own
      </button>
      <span data-testid="result">{result ?? "null"}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext resolveOwnCategoryId reserved name guard", () => {
  it.each(RESERVED_NAME_VARIANTS)(
    "rejects %j without creating a category",
    async (name) => {
      render(
        <CatalogProvider>
          <ResolveOwnCategoryIdNameProbe />
        </CatalogProvider>,
      );
      emitCategories([]);
      emitCatalog([]);

      await userEvent.type(screen.getByRole("textbox"), name);
      await userEvent.click(screen.getByText("resolve-own"));

      expect(createCategory).not.toHaveBeenCalled();
      expect(screen.getByTestId("result")).toHaveTextContent("null");
      expect(screen.getByTestId("error")).toHaveTextContent(
        i18n.t("catalog.reservedCategoryName", { name: name.trim() }),
      );
    },
  );
});

function ResolveCategoryIdNameProbe() {
  const { resolveCategoryId, catalogError } = useCatalog();
  const [name, setName] = useState("");
  const [result, setResult] = useState(null);
  return (
    <div>
      <input value={name} onChange={(e) => setName(e.target.value)} />
      <button
        type="button"
        onClick={async () => setResult(await resolveCategoryId(name))}
      >
        resolve
      </button>
      <span data-testid="result">{result ?? "null"}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext resolveCategoryId reserved name guard", () => {
  it.each(RESERVED_NAME_VARIANTS)(
    "rejects %j without creating a category",
    async (name) => {
      render(
        <CatalogProvider>
          <ResolveCategoryIdNameProbe />
        </CatalogProvider>,
      );
      emitCategories([]);
      emitCatalog([]);

      await userEvent.type(screen.getByRole("textbox"), name);
      await userEvent.click(screen.getByText("resolve"));

      expect(createCategory).not.toHaveBeenCalled();
      expect(screen.getByTestId("result")).toHaveTextContent("null");
      expect(screen.getByTestId("error")).toHaveTextContent(
        i18n.t("catalog.reservedCategoryName", { name: name.trim() }),
      );
    },
  );
});

function RenameCategoryNameProbe() {
  const { renameCategory: contextRenameCategory, catalogError } = useCatalog();
  const [newName, setNewName] = useState("");
  const [result, setResult] = useState(null);
  return (
    <div>
      <input value={newName} onChange={(e) => setNewName(e.target.value)} />
      <button
        type="button"
        onClick={async () =>
          setResult(await contextRenameCategory("cat-1", newName))
        }
      >
        rename
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext renameCategory reserved name guard", () => {
  it.each(RESERVED_NAME_VARIANTS)(
    "rejects %j without calling the rename service",
    async (newName) => {
      render(
        <CatalogProvider>
          <RenameCategoryNameProbe />
        </CatalogProvider>,
      );
      emitCategories([]);
      emitCatalog([]);

      await userEvent.type(screen.getByRole("textbox"), newName);
      await userEvent.click(screen.getByText("rename"));

      expect(renameCategory).not.toHaveBeenCalled();
      expect(screen.getByTestId("result")).toHaveTextContent("false");
      expect(screen.getByTestId("error")).toHaveTextContent(
        i18n.t("catalog.reservedCategoryName", { name: newName.trim() }),
      );
    },
  );
});

function CreateCategoryNameProbe() {
  const { createCategory: contextCreateCategory, catalogError } = useCatalog();
  const [name, setName] = useState("");
  const [result, setResult] = useState(null);
  return (
    <div>
      <input value={name} onChange={(e) => setName(e.target.value)} />
      <button
        type="button"
        onClick={async () =>
          setResult(await contextCreateCategory(name, false))
        }
      >
        create
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext createCategory reserved name guard", () => {
  it.each(RESERVED_NAME_VARIANTS)(
    "rejects %j without calling the create service",
    async (name) => {
      render(
        <CatalogProvider>
          <CreateCategoryNameProbe />
        </CatalogProvider>,
      );
      emitCategories([]);
      emitCatalog([]);

      await userEvent.type(screen.getByRole("textbox"), name);
      await userEvent.click(screen.getByText("create"));

      expect(createCategory).not.toHaveBeenCalled();
      expect(screen.getByTestId("result")).toHaveTextContent("false");
      expect(screen.getByTestId("error")).toHaveTextContent(
        i18n.t("catalog.reservedCategoryName", { name: name.trim() }),
      );
    },
  );
});

function SaveToCatalogNameProbe() {
  const { saveToCatalog: contextSaveToCatalog, catalogError } = useCatalog();
  const [categoryName, setCategoryName] = useState("");
  const [result, setResult] = useState(null);
  return (
    <div>
      <input
        value={categoryName}
        onChange={(e) => setCategoryName(e.target.value)}
      />
      <button
        type="button"
        onClick={async () =>
          setResult(await contextSaveToCatalog("Maslo", categoryName))
        }
      >
        save
      </button>
      <span data-testid="result">{result ?? "null"}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext saveToCatalog reserved name guard", () => {
  it.each(RESERVED_NAME_VARIANTS)(
    "rejects %j, keeps the error visible, and does not save the item",
    async (categoryName) => {
      render(
        <CatalogProvider>
          <SaveToCatalogNameProbe />
        </CatalogProvider>,
      );
      emitCategories([]);
      emitCatalog([]);

      await userEvent.type(screen.getByRole("textbox"), categoryName);
      await userEvent.click(screen.getByText("save"));

      expect(createCategory).not.toHaveBeenCalled();
      expect(saveToCatalog).not.toHaveBeenCalled();
      expect(screen.getByTestId("result")).toHaveTextContent("null");
      expect(screen.getByTestId("error")).toHaveTextContent(
        i18n.t("catalog.reservedCategoryName", { name: categoryName.trim() }),
      );
    },
  );
});

function FindOwnCatalogItemProbe({ text }) {
  const { findOwnCatalogItemByText } = useCatalog();
  const found = findOwnCatalogItemByText(text);
  return <span data-testid="result">{found ? found.id : "null"}</span>;
}

describe("CatalogContext findOwnCatalogItemByText", () => {
  it("finds a manageable catalog item by exact normalized text", () => {
    render(
      <CatalogProvider>
        <FindOwnCatalogItemProbe text="  mlieko  " />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([{ id: "ci-1", text: "Mlieko", createdBy: "test-uid" }]);

    expect(screen.getByTestId("result")).toHaveTextContent("ci-1");
  });

  it("returns null when the matching item belongs to someone else", () => {
    render(
      <CatalogProvider>
        <FindOwnCatalogItemProbe text="Mlieko" />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([{ id: "ci-1", text: "Mlieko", createdBy: "someone-else" }]);

    expect(screen.getByTestId("result")).toHaveTextContent("null");
  });

  it("returns null when there is no text match", () => {
    render(
      <CatalogProvider>
        <FindOwnCatalogItemProbe text="Banán" />
      </CatalogProvider>,
    );
    emitCategories([]);
    emitCatalog([{ id: "ci-1", text: "Mlieko", createdBy: "test-uid" }]);

    expect(screen.getByTestId("result")).toHaveTextContent("null");
  });
});

function SuggestionNamesProbe() {
  const { categorySuggestionNames } = useCatalog();
  return <span data-testid="result">{categorySuggestionNames.join(",")}</span>;
}

describe("CatalogContext categorySuggestionNames", () => {
  it("includes both own and system category names", () => {
    render(
      <CatalogProvider>
        <SuggestionNamesProbe />
      </CatalogProvider>,
    );
    emitCategories([
      { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
      { id: "cat-2", name: "Novinky", createdBy: "admin", isSystem: true },
    ]);
    emitCatalog([]);

    expect(screen.getByTestId("result")).toHaveTextContent("Mliečne");
    expect(screen.getByTestId("result")).toHaveTextContent("Novinky");
  });

  it("dedupes by name, own winning over a system category with the same name", () => {
    render(
      <CatalogProvider>
        <SuggestionNamesProbe />
      </CatalogProvider>,
    );
    emitCategories([
      { id: "cat-sys", name: "Mliečne", createdBy: "admin", isSystem: true },
      {
        id: "cat-own",
        name: "Mliečne",
        createdBy: "test-uid",
        isSystem: false,
      },
    ]);
    emitCatalog([]);

    const names = screen.getByTestId("result").textContent.split(",");
    expect(names.filter((n) => n === "Mliečne")).toHaveLength(1);
  });

  it("does not include a listmate's private category name, only own + system", () => {
    render(
      <CatalogProvider>
        <SuggestionNamesProbe />
      </CatalogProvider>,
    );
    emitCategories([
      {
        id: "cat-own",
        name: "Mliečne",
        createdBy: "test-uid",
        isSystem: false,
      },
      { id: "cat-sys", name: "Novinky", createdBy: "admin", isSystem: true },
      {
        id: "cat-mate",
        name: "Pekáreň",
        createdBy: "mate-uid",
        isSystem: false,
      },
    ]);
    emitCatalog([]);

    const names = screen.getByTestId("result").textContent.split(",");
    expect(names).toContain("Mliečne");
    expect(names).toContain("Novinky");
    expect(names).not.toContain("Pekáreň");
  });
});

describe("CatalogContext listMateUids wiring", () => {
  it("passes listMateUids from useAuth through to subscribeToCategories", () => {
    useAuth.mockReturnValue({
      user: { uid: "test-uid" },
      isAdmin: false,
      listMateUids: ["mate-1", "mate-2"],
    });
    render(
      <CatalogProvider>
        <div />
      </CatalogProvider>,
    );

    expect(subscribeToCategories).toHaveBeenCalledWith(
      "test-uid",
      ["mate-1", "mate-2"],
      expect.any(Function),
      expect.any(Function),
    );
  });
});

function CategoriesProbe() {
  const { categories } = useCatalog();
  return (
    <span data-testid="categories">
      {categories.map((c) => c.id).join(",")}
    </span>
  );
}

describe("CatalogContext subscribeToCatalog category id filtering", () => {
  it("excludes a listmate's non-system category id from subscribeToCatalog, even though it stays in the emitted categories state", () => {
    useAuth.mockReturnValue({
      user: { uid: "test-uid" },
      isAdmin: false,
      listMateUids: ["mate-uid"],
    });
    render(
      <CatalogProvider>
        <CategoriesProbe />
      </CatalogProvider>,
    );

    emitCategories([
      {
        id: "cat-own",
        name: "Mliečne",
        createdBy: "test-uid",
        isSystem: false,
      },
      {
        id: "cat-sys",
        name: "Novinky",
        createdBy: "admin-uid",
        isSystem: true,
      },
      {
        id: "cat-mate",
        name: "Pekáreň",
        createdBy: "mate-uid",
        isSystem: false,
      },
    ]);

    // the full categoryData (including the listmate's category) is still
    // exposed via `categories`, so display/grouping keeps working
    expect(screen.getByTestId("categories")).toHaveTextContent(
      "cat-own,cat-sys,cat-mate",
    );

    // but only own + system category ids are used to fetch catalog items,
    // so a listmate's private catalog items never leak in
    expect(subscribeToCatalog).toHaveBeenCalledWith(
      ["cat-own", "cat-sys"],
      expect.any(Function),
      expect.any(Function),
    );
  });
});
