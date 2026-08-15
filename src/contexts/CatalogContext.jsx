import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  createCategory as serviceCreateCategory,
  deleteCatalogItem as serviceDeleteCatalogItem,
  deleteCategory as serviceDeleteCategory,
  moveCatalogItemToCategory as serviceMoveCatalogItemToCategory,
  renameCategory as serviceRenameCategory,
  saveToCatalog as serviceSaveToCatalog,
  subscribeToCatalog,
  subscribeToCategories,
  updateCatalogItem as serviceUpdateCatalogItem,
} from "../services/catalog";
import { useAuth } from "./AuthContext";
import en from "../locales/en.json";
import sk from "../locales/sk.json";

const CatalogContext = createContext(null);

// Cross-script homoglyphs (e.g. Cyrillic look-alikes) and non-decomposable
// Latin-extended letters (ø, đ, ß, ł) are not caught by this normalization —
// out of scope for this guard, see issue #139.
const normalizeForComparison = (s) =>
  s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

const RESERVED_CATEGORY_NAMES = new Set(
  [sk["catalog.uncategorized"], en["catalog.uncategorized"]].map(
    normalizeForComparison,
  ),
);

export function CatalogProvider({ children }) {
  const { t } = useTranslation();
  const { user, isAdmin, listMateUids } = useAuth();
  const [catalogItems, setCatalogItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState(null);

  const assertNotReserved = (name) => {
    if (RESERVED_CATEGORY_NAMES.has(normalizeForComparison(name))) {
      throw new Error(t("catalog.reservedCategoryName", { name: name.trim() }));
    }
  };

  useEffect(() => {
    if (!user) {
      setCatalogItems([]);
      setCategories([]);
      setLoadingCatalog(false);
      return undefined;
    }

    setLoadingCatalog(true);
    let unsubscribeItems = () => {};

    const unsubscribeCategories = subscribeToCategories(
      user.uid,
      listMateUids,
      (categoryData) => {
        setCategories(categoryData);
        unsubscribeItems();
        const ownAndSystemCategoryIds = categoryData
          .filter((c) => c.isSystem || c.createdBy === user.uid)
          .map((c) => c.id);
        unsubscribeItems = subscribeToCatalog(
          ownAndSystemCategoryIds,
          (itemData) => {
            setCatalogItems(itemData);
            setLoadingCatalog(false);
          },
          (err) => {
            setCatalogError(err.message);
            setLoadingCatalog(false);
          },
        );
      },
      (err) => {
        setCatalogError(err.message);
        setLoadingCatalog(false);
      },
    );

    return () => {
      unsubscribeCategories();
      unsubscribeItems();
    };
  }, [user, listMateUids]);

  const isInCatalog = useCallback(
    (text) => {
      const normalized = text.trim().toLowerCase();
      return catalogItems.some(
        (item) => item.text.trim().toLowerCase() === normalized,
      );
    },
    [catalogItems],
  );

  const canManageCatalogItem = useCallback(
    (item) => isAdmin || item.createdBy === user?.uid,
    [isAdmin, user],
  );

  const findOwnCatalogItemByText = useCallback(
    (text) => {
      const normalized = text.trim().toLowerCase();
      return (
        catalogItems.find(
          (item) =>
            item.text.trim().toLowerCase() === normalized &&
            canManageCatalogItem(item),
        ) ?? null
      );
    },
    [catalogItems, canManageCatalogItem],
  );

  // `categories` also includes listmates' categories (needed so
  // groupListItemsByCategory can label an already-categorized shared-list
  // item), but listmates' categories must not leak into suggestion/
  // resolution scope — only own + system categories are eligible there.
  const ownAndSystemCategories = useMemo(
    () => categories.filter((c) => c.isSystem || c.createdBy === user?.uid),
    [categories, user],
  );

  const categorySuggestionNames = useMemo(() => {
    const own = ownAndSystemCategories.filter(
      (c) => !c.isSystem && c.createdBy === user?.uid,
    );
    const rest = ownAndSystemCategories.filter((c) => c.isSystem);
    const byName = new Map();
    [...own, ...rest].forEach((c) => {
      const key = c.name.trim().toLowerCase();
      if (!byName.has(key)) byName.set(key, c);
    });
    return [...byName.values()].map((c) => c.name);
  }, [ownAndSystemCategories, user?.uid]);

  const canManageCategory = useCallback(
    (category) =>
      isAdmin || (!category.isSystem && category.createdBy === user?.uid),
    [isAdmin, user],
  );

  const resolveOwnCategoryId = async (categoryName) => {
    try {
      assertNotReserved(categoryName);
      const trimmedName = categoryName.trim();
      // Unlike canManageCategory, admins don't get a pass here: this always
      // resolves/creates the *personal* category for the current user, even
      // for admins, so a same-named system category is never reused.
      const own = categories.filter(
        (c) => !c.isSystem && c.createdBy === user?.uid,
      );
      const existing = own.find(
        (c) =>
          normalizeForComparison(c.name) ===
          normalizeForComparison(trimmedName),
      );
      const categoryId =
        existing?.id ??
        (await serviceCreateCategory(trimmedName, user.uid, false));
      setCatalogError(null);
      return categoryId;
    } catch (err) {
      setCatalogError(err.message);
      return null;
    }
  };

  const resolveCategoryId = async (categoryName) => {
    try {
      assertNotReserved(categoryName);
      const trimmedName = categoryName.trim();
      const existing = ownAndSystemCategories.find(
        (c) =>
          normalizeForComparison(c.name) ===
          normalizeForComparison(trimmedName),
      );
      if (existing) {
        setCatalogError(null);
        return existing.id;
      }
      return await resolveOwnCategoryId(categoryName);
    } catch (err) {
      setCatalogError(err.message);
      return null;
    }
  };

  const saveToCatalog = async (text, categoryName) => {
    try {
      const categoryId = await resolveOwnCategoryId(categoryName);
      if (categoryId === null) return null;
      await serviceSaveToCatalog(text, categoryId, user.uid);
      setCatalogError(null);
      return categoryId;
    } catch (err) {
      setCatalogError(err.message);
      return null;
    }
  };

  const moveCatalogItemToCategory = async (itemId, categoryId) => {
    try {
      await serviceMoveCatalogItemToCategory(itemId, categoryId);
      setCatalogError(null);
      return true;
    } catch (err) {
      setCatalogError(err.message);
      return false;
    }
  };

  const updateCatalogItem = async (id, fields) => {
    try {
      await serviceUpdateCatalogItem(id, fields);
      setCatalogError(null);
      return true;
    } catch (err) {
      setCatalogError(err.message);
      return false;
    }
  };

  const deleteCatalogItem = async (id) => {
    try {
      await serviceDeleteCatalogItem(id);
      setCatalogError(null);
      return true;
    } catch (err) {
      setCatalogError(err.message);
      return false;
    }
  };

  const createCategory = async (name, isSystem) => {
    try {
      assertNotReserved(name);
      await serviceCreateCategory(name, user.uid, !!isSystem && isAdmin);
      setCatalogError(null);
      return true;
    } catch (err) {
      setCatalogError(err.message);
      return false;
    }
  };

  const renameCategory = async (categoryId, newName) => {
    try {
      assertNotReserved(newName);
      await serviceRenameCategory(categoryId, newName);
      setCatalogError(null);
      return true;
    } catch (err) {
      setCatalogError(err.message);
      return false;
    }
  };

  const canDeleteCategory = useCallback(
    (categoryId) => {
      const hasItems = catalogItems.some(
        (item) => item.categoryId === categoryId,
      );
      if (hasItems) {
        const category = categories.find((c) => c.id === categoryId);
        setCatalogError(
          t("catalog.categoryNotEmpty", { name: category?.name ?? "" }),
        );
        return false;
      }
      return true;
    },
    [catalogItems, categories, t],
  );

  const deleteCategory = async (categoryId) => {
    try {
      const itemIds = catalogItems
        .filter((item) => item.categoryId === categoryId)
        .map((item) => item.id);
      await serviceDeleteCategory(categoryId, itemIds);
      setCatalogError(null);
      return true;
    } catch (err) {
      setCatalogError(err.message);
      return false;
    }
  };

  const addItemToCategory = async (categoryId, text) => {
    try {
      await serviceSaveToCatalog(text, categoryId, user.uid);
      setCatalogError(null);
      return true;
    } catch (err) {
      setCatalogError(err.message);
      return false;
    }
  };

  const clearCatalogError = () => setCatalogError(null);

  const value = {
    catalogItems,
    categories,
    loadingCatalog,
    isInCatalog,
    saveToCatalog,
    moveCatalogItemToCategory,
    updateCatalogItem,
    deleteCatalogItem,
    createCategory,
    renameCategory,
    deleteCategory,
    canDeleteCategory,
    addItemToCategory,
    canManageCatalogItem,
    canManageCategory,
    catalogError,
    clearCatalogError,
    resolveOwnCategoryId,
    resolveCategoryId,
    findOwnCatalogItemByText,
    categorySuggestionNames,
  };

  return (
    <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
  );
}

export function useCatalog() {
  const context = useContext(CatalogContext);
  if (!context) {
    throw new Error("useCatalog must be used within CatalogProvider");
  }
  return context;
}
