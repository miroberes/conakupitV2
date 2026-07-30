import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteCatalogItem,
  renameCategory,
  saveToCatalog,
  subscribeToCatalog,
  updateCatalogItem,
} from "../services/catalog";
import { useAuth } from "./AuthContext";
import { CatalogProvider, useCatalog } from "./CatalogContext";

vi.mock("./AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../services/catalog", () => ({
  subscribeToCatalog: vi.fn(),
  saveToCatalog: vi.fn(),
  updateCatalogItem: vi.fn(),
  renameCategory: vi.fn(),
  deleteCatalogItem: vi.fn(),
}));

let latestOnNext;

beforeEach(() => {
  latestOnNext = null;
  useAuth.mockReset();
  useAuth.mockReturnValue({
    user: { uid: "test-uid" },
    isAdmin: false,
    canEditCatalog: true,
  });
  subscribeToCatalog.mockReset();
  subscribeToCatalog.mockImplementation((onNext) => {
    latestOnNext = onNext;
    return () => {};
  });
  saveToCatalog.mockReset();
  updateCatalogItem.mockReset();
  renameCategory.mockReset();
  deleteCatalogItem.mockReset();
});

function emitCatalog(items) {
  act(() => {
    latestOnNext(items);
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
  emitCatalog([
    { id: "1", text: "Mlieko", category: "Mliečne" },
    { id: "2", text: "Chlieb", category: "Pekáreň" },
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

describe("CatalogContext saveToCatalog", () => {
  it("adds the item under the current user's uid and returns true on success", async () => {
    saveToCatalog.mockResolvedValueOnce();
    render(
      <CatalogProvider>
        <SaveProbe />
      </CatalogProvider>,
    );

    await userEvent.click(screen.getByText("save"));

    expect(saveToCatalog).toHaveBeenCalledWith("Maslo", "Mliečne", "test-uid");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });

  it("returns false and surfaces the error message on failure", async () => {
    saveToCatalog.mockRejectedValueOnce(new Error("network down"));
    render(
      <CatalogProvider>
        <SaveProbe />
      </CatalogProvider>,
    );

    await userEvent.click(screen.getByText("save"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("network down");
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
          const success = await contextUpdate("1", {
            text: "Maslo",
            category: "Mliečne",
          });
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

    await userEvent.click(screen.getByText("update"));

    expect(updateCatalogItem).toHaveBeenCalledWith("1", {
      text: "Maslo",
      category: "Mliečne",
    });
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns false and surfaces the error message on failure", async () => {
    updateCatalogItem.mockRejectedValueOnce(new Error("permission denied"));
    render(
      <CatalogProvider>
        <UpdateProbe />
      </CatalogProvider>,
    );

    await userEvent.click(screen.getByText("update"));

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
          const success = await contextRenameCategory("Mliečne", "Chladené");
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

function renderRenameCategory() {
  render(
    <CatalogProvider>
      <RenameCategoryProbe />
    </CatalogProvider>,
  );
  emitCatalog([
    { id: "1", text: "Mlieko", category: "Mliečne" },
    { id: "2", text: "Jogurt", category: "Mliečne" },
    { id: "3", text: "Chlieb", category: "Pekáreň" },
  ]);
}

describe("CatalogContext renameCategory", () => {
  it("calls the service with only the matching item ids and returns true on success", async () => {
    renameCategory.mockResolvedValueOnce();
    renderRenameCategory();

    await userEvent.click(screen.getByText("rename"));

    expect(renameCategory).toHaveBeenCalledWith(["1", "2"], "Chladené");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns false and surfaces the error message on failure", async () => {
    renameCategory.mockRejectedValueOnce(new Error("permission denied"));
    renderRenameCategory();

    await userEvent.click(screen.getByText("rename"));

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

    await userEvent.click(screen.getByText("delete"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("permission denied");
  });
});

function ManageProbe({ item }) {
  const { canManageCatalogItem } = useCatalog();
  return <span data-testid="result">{String(canManageCatalogItem(item))}</span>;
}

describe("CatalogContext canManageCatalogItem", () => {
  it("is true for an item the current user created", () => {
    render(
      <CatalogProvider>
        <ManageProbe item={{ createdBy: "test-uid" }} />
      </CatalogProvider>,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("is false for another user's item when not an admin", () => {
    render(
      <CatalogProvider>
        <ManageProbe item={{ createdBy: "someone-else" }} />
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
        <ManageProbe item={{ createdBy: "someone-else" }} />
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
        <ManageProbe item={{ createdBy: "test-uid" }} />
      </CatalogProvider>,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("false");
  });
});
