import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import { ListsProvider } from "./contexts/ListsContext";
import ErrorBoundary from "./components/ErrorBoundary";
import App from "./App";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <ListsProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </ListsProvider>
      </AuthProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
