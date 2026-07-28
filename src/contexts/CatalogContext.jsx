import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  saveToCatalog as serviceSaveToCatalog,
  subscribeToCatalog,
} from "../services/catalog";
import { useAuth } from "./AuthContext";

const CatalogContext = createContext(null);

export function CatalogProvider({ children }) {
  const { user } = useAuth();
  const [catalogItems, setCatalogItems] = useState([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState(null);

  useEffect(() => {
    if (!user) {
      setCatalogItems([]);
      setLoadingCatalog(false);
      return undefined;
    }

    setLoadingCatalog(true);
    const unsubscribe = subscribeToCatalog(
      (data) => {
        setCatalogItems(data);
        setLoadingCatalog(false);
      },
      (err) => {
        setCatalogError(err.message);
        setLoadingCatalog(false);
      },
    );

    return () => unsubscribe();
  }, [user]);

  const categories = useMemo(() => {
    const unique = new Set(catalogItems.map((item) => item.category));
    return [...unique].sort((a, b) => a.localeCompare(b));
  }, [catalogItems]);

  const isInCatalog = useCallback(
    (text) => {
      const normalized = text.trim().toLowerCase();
      return catalogItems.some(
        (item) => item.text.trim().toLowerCase() === normalized,
      );
    },
    [catalogItems],
  );

  const saveToCatalog = async (text, category) => {
    try {
      await serviceSaveToCatalog(text, category);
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
    loadingCatalog,
    categories,
    isInCatalog,
    saveToCatalog,
    catalogError,
    clearCatalogError,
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
