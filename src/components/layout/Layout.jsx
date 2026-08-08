import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import { useEffect, useState } from "react";
import styled, { ThemeProvider, createGlobalStyle } from "styled-components";
import { useNavigate } from "react-router-dom";
import { buildTheme } from "../../theme";
import { useAuth } from "../../contexts/AuthContext";
import { useColorScheme } from "../../contexts/ColorSchemeContext";
import { useLists } from "../../contexts/ListsContext";
import unreadNoteItemUrl from "../../utils/unreadNoteItemUrl";
import {
  autoemail,
  autologin,
  autopass,
} from "../../configuration/configuration";
import Header from "./Header";
import Footer from "./Footer";
import SideMenu from "../navigation/SideMenu";

const GlobalStyle = createGlobalStyle`
  *, *::before, *::after {
    box-sizing: border-box;
  }
  /* backstop: keep the layout viewport pinned to device width — see issue #102 */
  html, body {
    overflow-x: hidden;
  }
  body {
    margin: 0;
    padding: 0;
    font-family: ${(props) => props.theme.font.body};
    background: ${(props) => props.theme.colors.bg};
    color: ${(props) => props.theme.colors.text};
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }
`;

const Page = styled.div`
  min-height: 100vh;
`;

const Inner = styled.div`
  max-width: ${(props) => props.theme.maxWidth};
  margin: 0 auto;
  background: ${(props) => props.theme.colors.surface};
  min-height: 100vh;
  border-left: 1px solid ${(props) => props.theme.colors.border};
  border-right: 1px solid ${(props) => props.theme.colors.border};
`;

const Main = styled.main``;

function Layout({ children }) {
  const { user, login } = useAuth();
  const { unreadNoteItems } = useLists();
  const navigate = useNavigate();
  const handleSelectUnreadItem = (entry) => navigate(unreadNoteItemUrl(entry));
  const [isSideMenuShown, setIsSideMenuShown] = useState(false);
  const { scheme } = useColorScheme();
  const theme = buildTheme(scheme);

  // Deliberate one-time dev bootstrap: only ever run once on mount,
  // regardless of `login`'s identity across renders.
  useEffect(() => {
    if (autologin) {
      login(autoemail, autopass);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <ThemeProvider theme={theme}>
      <GlobalStyle />
      <Page>
        <Inner>
          <Header
            isAuthenticated={!!user}
            toggleSideMenu={() => setIsSideMenuShown((prev) => !prev)}
            hasUnreadNotes={unreadNoteItems.length > 0}
            unreadNoteItems={unreadNoteItems}
            onSelectUnreadItem={handleSelectUnreadItem}
          />
          {isSideMenuShown && (
            <SideMenu
              isAuthenticated={!!user}
              close={() => setIsSideMenuShown(false)}
              unreadNoteItems={unreadNoteItems}
              onSelectUnreadItem={handleSelectUnreadItem}
            />
          )}
          <Main>{children}</Main>
          <Footer />
        </Inner>
      </Page>
    </ThemeProvider>
  );
}

export default Layout;
