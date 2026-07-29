import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./i18n";
import { AuthProvider } from "./contexts/AuthContext";
import { CatalogProvider } from "./contexts/CatalogContext";
import { ListsProvider } from "./contexts/ListsContext";
import ErrorBoundary from "./components/ErrorBoundary";
import App from "./App";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <CatalogProvider>
          <ListsProvider>
            <BrowserRouter>
              <App />
            </BrowserRouter>
          </ListsProvider>
        </CatalogProvider>
      </AuthProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
