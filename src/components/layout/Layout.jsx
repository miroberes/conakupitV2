import React, { useEffect, useState } from "react";
import styled, { ThemeProvider, createGlobalStyle } from "styled-components";
import theme from "../../theme";
import { useAuth } from "../../contexts/AuthContext";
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
  body {
    margin: 0;
    padding: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Roboto", "Oxygen",
      "Ubuntu", "Cantarell", "Fira Sans", "Droid Sans", "Helvetica Neue", sans-serif;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }
`;

const Page = styled.div`
  background: #eef0f5;
  min-height: 100vh;
  color: ${(props) => props.theme.mainBlack};
`;

const Inner = styled.div`
  max-width: ${(props) => props.theme.maxWidth};
  margin: 0 auto;
  background: ${(props) => props.theme.mainWhite};
  min-height: 100vh;
  box-shadow: 0 0 60px rgba(0, 0, 0, 0.12);
  white-space: pre-line;
`;

const Main = styled.main`
  text-align: center;
`;

function Layout({ children }) {
  const { user, login } = useAuth();
  const [isSideMenuShown, setIsSideMenuShown] = useState(false);

  useEffect(() => {
    if (autologin) {
      login(autoemail, autopass);
    }
  }, []);

  return (
    <ThemeProvider theme={theme}>
      <GlobalStyle />
      <Page>
        <Inner>
          <Header
            isAuthenticated={!!user}
            toggleSideMenu={() => setIsSideMenuShown((prev) => !prev)}
          />
          {isSideMenuShown && (
            <SideMenu
              isAuthenticated={!!user}
              close={() => setIsSideMenuShown(false)}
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
