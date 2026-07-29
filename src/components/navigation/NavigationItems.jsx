import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import logo from "../../assets/logo.png";
import loginIcon from "../../assets/loginIcon.png";
import NavigationItem from "./NavigationItem";
import UserMenu from "./UserMenu";
import LanguageSwitcher from "./LanguageSwitcher";
import { useAuth } from "../../contexts/AuthContext";

const NavigationItemsUl = styled.ul`
  margin: 0;
  padding: 0;
  display: flex;
  justify-content: space-between;
  list-style-type: none;

  @media (max-width: 499px) {
    flex-direction: column;
  }
`;

function NavigationItems({ isAuthenticated, close }) {
  const { user } = useAuth();
  const { t } = useTranslation();
  return (
    <NavigationItemsUl>
      {!isAuthenticated && (
        <NavigationItem
          clicked={close}
          link="/"
          icon={logo}
          altText="Čo nakúpiť - Domov"
          caption={t("nav.home")}
        />
      )}
      <LanguageSwitcher />
      {isAuthenticated && user ? (
        <UserMenu user={user} close={close} />
      ) : (
        <NavigationItem
          clicked={close}
          link="/login"
          icon={loginIcon}
          altText="Čo nakúpiť - Prihlásiť"
          caption={t("nav.login")}
        />
      )}
    </NavigationItemsUl>
  );
}

export default NavigationItems;
