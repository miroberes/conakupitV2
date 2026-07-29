import React from "react";
import styled from "styled-components";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import NavigationItems from "../navigation/NavigationItems";
import SideMenuToggle from "../navigation/SideMenuToggle";
const StyledHeader = styled.header`
  margin: 0 auto;
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
`;

const AppName = styled(Link)`
  color: ${(props) => props.theme.mainDark};
  font-weight: bold;
  font-size: 1.1rem;
  text-decoration: none;
  white-space: nowrap;
`;

const HidingNavigation = styled.div`
  flex: 1;

  @media (max-width: 499px) {
    display: none;
  }
`;

function Header({ isAuthenticated, toggleSideMenu }) {
  const { t } = useTranslation();
  return (
    <StyledHeader>
      <AppName to="/">{t("app.name")}</AppName>
      <HidingNavigation>
        <NavigationItems isAuthenticated={isAuthenticated} />
      </HidingNavigation>
      <SideMenuToggle clicked={toggleSideMenu} />
    </StyledHeader>
  );
}

export default Header;
