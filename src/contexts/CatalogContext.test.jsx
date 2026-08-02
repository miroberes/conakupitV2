import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "../i18n";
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
    canEditCatalog: true,
  });
  subscribeToCatalog.mockReset();
  subscribeToCatalog.mockImplementation((categoryIds, onNext) => {
    latestItemsOnNext = onNext;
    return () => {};
  });
  subscribeToCategories.mockReset();
  subscribeToCategories.mockImplementation((uid, onNext) => {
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
          const success = await contextSaveToCatalog("Maslo", "Mliečne");
          setResult(success);
        }}
      >
        save
      </button>
      <span data-testid="result">{String(result)}</span>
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
  it("reuses an existing manageable category matched by name and returns true", async () => {
    saveToCatalog.mockResolvedValueOnce();
    renderSaveProbe([
      { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    ]);

    await userEvent.click(screen.getByText("save"));

    expect(createCategory).not.toHaveBeenCalled();
    expect(saveToCatalog).toHaveBeenCalledWith("Maslo", "cat-1", "test-uid");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });

  it("ignores a same-named category the user cannot manage and creates a new one instead", async () => {
    createCategory.mockResolvedValueOnce("cat-new");
    saveToCatalog.mockResolvedValueOnce();
    renderSaveProbe([
      { id: "cat-1", name: "Mliečne", createdBy: "someone-else", isSystem: false },
    ]);

    await userEvent.click(screen.getByText("save"));

    expect(createCategory).toHaveBeenCalledWith("Mliečne", "test-uid", false);
    expect(saveToCatalog).toHaveBeenCalledWith(
      "Maslo",
      "cat-new",
      "test-uid",
    );
  });

  it("creates a new category when no name match exists, then saves the item", async () => {
    createCategory.mockResolvedValueOnce("cat-new");
    saveToCatalog.mockResolvedValueOnce();
    renderSaveProbe([]);

    await userEvent.click(screen.getByText("save"));

    expect(createCategory).toHaveBeenCalledWith("Mliečne", "test-uid", false);
    expect(saveToCatalog).toHaveBeenCalledWith(
      "Maslo",
      "cat-new",
      "test-uid",
    );
  });

  it("returns false and surfaces the error message on failure", async () => {
    saveToCatalog.mockRejectedValueOnce(new Error("network down"));
    renderSaveProbe([
      { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    ]);

    await userEvent.click(screen.getByText("save"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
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
          const success = await contextMove("item-1", "Mliečne");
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

function renderMoveProbe(categories) {
  render(
    <CatalogProvider>
      <MoveCatalogItemProbe />
    </CatalogProvider>,
  );
  emitCategories(categories);
  emitCatalog([]);
}

describe("CatalogContext moveCatalogItemToCategory", () => {
  it("reuses an existing manageable category matched by name and returns true", async () => {
    moveCatalogItemToCategory.mockResolvedValueOnce();
    renderMoveProbe([
      { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    ]);

    await userEvent.click(screen.getByText("move"));

    expect(createCategory).not.toHaveBeenCalled();
    expect(moveCatalogItemToCategory).toHaveBeenCalledWith("item-1", "cat-1");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });

  it("creates a new category when no name match exists, then moves the item into it", async () => {
    createCategory.mockResolvedValueOnce("cat-new");
    moveCatalogItemToCategory.mockResolvedValueOnce();
    renderMoveProbe([]);

    await userEvent.click(screen.getByText("move"));

    expect(createCategory).toHaveBeenCalledWith("Mliečne", "test-uid", false);
    expect(moveCatalogItemToCategory).toHaveBeenCalledWith("item-1", "cat-new");
  });

  it("returns false and surfaces the error message on failure", async () => {
    moveCatalogItemToCategory.mockRejectedValueOnce(new Error("permission denied"));
    renderMoveProbe([
      { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    ]);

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
      canEditCatalog: true,
    });
    render(
      <CatalogProvider>
        <ManageItemProbe item={{ createdBy: "someone-else" }} />
      </CatalogProvider>,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("is false for the user's own item when canEditCatalog is false", () => {
    useAuth.mockReturnValue({
      user: { uid: "test-uid" },
      isAdmin: false,
      canEditCatalog: false,
    });
    render(
      <CatalogProvider>
        <ManageItemProbe item={{ createdBy: "test-uid" }} />
      </CatalogProvider>,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("false");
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
      canEditCatalog: true,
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
  const { createCategory: contextCreateCategory, catalogError } =
    useCatalog();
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
      canEditCatalog: true,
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
  const { renameCategory: contextRenameCategory, catalogError } =
    useCatalog();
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
  const { deleteCategory: contextDeleteCategory, catalogError } =
    useCatalog();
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
