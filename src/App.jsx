import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import Layout from "./components/layout/Layout";
import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import ListEditorPage from "./pages/ListEditorPage";
import ListDetailsPage from "./pages/ListDetailsPage";
import ProfilePage from "./pages/ProfilePage";
import MaintenancePage from "./pages/MaintenancePage";
import Spinner from "./components/ui/Spinner";
import { useAuth } from "./contexts/AuthContext";
import { useColorScheme } from "./contexts/ColorSchemeContext";
import { buildTheme } from "./theme";
import { maintenanceMode } from "./configuration/configuration";

function LogoutRoute() {
  const { logout } = useAuth();
  React.useEffect(() => {
    logout();
  }, [logout]);
  return <Navigate to="/" replace />;
}

function App() {
  const { user, loading } = useAuth();
  const { scheme } = useColorScheme();

  // Takes the entire app offline behind a static message: no routes, no
  // login form, nothing else mounts — deliberately bypasses Layout (its
  // Header/SideMenu/Footer) rather than just swapping out <Routes>, so it
  // needs its own ThemeProvider the way Layout normally supplies one.
  if (maintenanceMode) {
    return (
      <ThemeProvider theme={buildTheme(scheme)}>
        <MaintenancePage />
      </ThemeProvider>
    );
  }

  // Auth resolution is async (even the mock session-restore in
  // mockStore.js reads sessionStorage inside an effect, and real Firebase
  // Auth is async too), so `user` is still null on the very first render
  // after a fresh page load. Without this guard, that first render would
  // treat the visitor as logged out, skip the protected routes below, and
  // the catch-all route would redirect away (e.g. off a deep link like
  // /list-editor/:userId/:listSlug) before `user` gets a chance to resolve.
  if (loading) {
    return (
      <Layout>
        <Spinner />
      </Layout>
    );
  }

  return (
    <Layout>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/logout" element={<LogoutRoute />} />
        {user && (
          <>
            <Route path="/list-editor" element={<ListEditorPage />} />
            <Route
              path="/list-editor/:userId/:listSlug"
              element={<ListDetailsPage />}
            />
            <Route path="/profile" element={<ProfilePage />} />
          </>
        )}
        <Route path="/" element={<HomePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export default App;
