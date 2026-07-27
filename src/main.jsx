import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import { ListsProvider } from "./contexts/ListsContext";
import App from "./App";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AuthProvider>
      <ListsProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </ListsProvider>
    </AuthProvider>
  </React.StrictMode>,
);
