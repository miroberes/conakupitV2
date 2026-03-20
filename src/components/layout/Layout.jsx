import React, { useEffect, useState } from 'react';
import styled, { ThemeProvider, createGlobalStyle } from 'styled-components';
import { theme } from '../../theme';
import { useAuth } from '../../contexts/AuthContext';
import { autoemail, autologin, autopass } from '../../configuration/configuration';
import Header from './Header';
import Footer from './Footer';
import SideMenu from '../navigation/SideMenu';

const GlobalStyle = createGlobalStyle`
  *, *::before, *::after {
    box-sizing: border-box;
  }
  html {
    font-size: 10px;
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
  background: ${props => props.theme.mainWhite};
  color: ${props => props.theme.mainBlack};
  white-space: pre-line;
`;

const Inner = styled.div`
  max-width: ${props => props.theme.maxWidth};
  padding: 10px 0;
  margin: 0 auto;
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
            toggleSideMenu={() => setIsSideMenuShown(prev => !prev)}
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
