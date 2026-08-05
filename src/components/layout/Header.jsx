import React from "react";
import styled from "styled-components";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import NavigationItems from "../navigation/NavigationItems";
import SideMenuToggle from "../navigation/SideMenuToggle";

const StyledHeader = styled.header`
  padding: 16px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const AppName = styled(Link)`
  font-family: ${(props) => props.theme.font.display};
  color: ${(props) => props.theme.colors.text};
  font-weight: 700;
  font-size: 1.05rem;
  letter-spacing: -0.01em;
  text-decoration: none;
  white-space: nowrap;
`;

const HidingNavigation = styled.div`
  flex: 1;
  display: flex;
  justify-content: flex-end;

  @media (max-width: 499px) {
    display: none;
  }
`;

function Header({
  isAuthenticated,
  toggleSideMenu,
  hasUnreadNotes,
  unreadNoteItems,
  onSelectUnreadItem,
}) {
  const { t } = useTranslation();
  return (
    <StyledHeader>
      <AppName to="/">{t("app.name")}</AppName>
      <HidingNavigation>
        <NavigationItems
          isAuthenticated={isAuthenticated}
          unreadNoteItems={unreadNoteItems}
          onSelectUnreadItem={onSelectUnreadItem}
        />
      </HidingNavigation>
      <SideMenuToggle clicked={toggleSideMenu} hasUnreadNotes={hasUnreadNotes} />
    </StyledHeader>
  );
}

export default Header;
