import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import NavigationItem from "./NavigationItem";
import UserMenu from "./UserMenu";
import LanguageSwitcher from "./LanguageSwitcher";
import ThemeSwitcher from "./ThemeSwitcher";
import { useAuth } from "../../contexts/AuthContext";

const NavigationItemsUl = styled.ul`
  margin: 0;
  padding: 0;
  display: flex;
  align-items: center;
  gap: 20px;
  list-style-type: none;

  @media (max-width: 499px) {
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }
`;

function NavigationItems({
  isAuthenticated,
  close,
  unreadNoteItems,
  onSelectUnreadItem,
  showUnreadNotes = true,
}) {
  const { user } = useAuth();
  const { t } = useTranslation();
  return (
    <NavigationItemsUl>
      {!isAuthenticated && (
        <NavigationItem clicked={close} link="/" caption={t("nav.home")} />
      )}
      <LanguageSwitcher />
      <ThemeSwitcher />
      {isAuthenticated && user ? (
        <UserMenu
          user={user}
          close={close}
          unreadNoteItems={showUnreadNotes ? unreadNoteItems : []}
          onSelectUnreadItem={onSelectUnreadItem}
        />
      ) : (
        <NavigationItem
          clicked={close}
          link="/login"
          caption={t("nav.login")}
        />
      )}
    </NavigationItemsUl>
  );
}

export default NavigationItems;
