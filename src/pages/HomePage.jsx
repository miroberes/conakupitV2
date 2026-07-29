import React from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useAuth } from "../contexts/AuthContext";

const HomeTitle = styled(NavLink)`
  font-weight: bold;
  font-size: larger;
  text-decoration: none;
  color: ${(props) => props.theme.mainGray};
  &:hover {
    color: ${(props) => props.theme.mainDark};
  }
`;

const HomeSubtitle = styled(NavLink)`
  font-size: larger;
  text-decoration: none;
  color: ${(props) => props.theme.mainGray};
  &:hover {
    color: ${(props) => props.theme.mainDark};
  }
`;

const LoginLink = styled(NavLink)`
  font-size: larger;
  text-decoration: none;
  color: ${(props) => props.theme.mainGray};
  &:hover {
    color: ${(props) => props.theme.mainDark};
  }
`;

const LoginSubtitle = styled(NavLink)`
  font-weight: bold;
  font-size: larger;
  text-decoration: none;
  color: ${(props) => props.theme.mainGray};
  &:hover {
    color: ${(props) => props.theme.mainDark};
  }
`;

function HomePage() {
  const { user } = useAuth();
  const { t } = useTranslation();

  if (user) {
    return (
      <div>
        <HomeSubtitle to="/list-editor">
          <p>{t("home.shoppingListLink")}</p>
        </HomeSubtitle>
        <HomeTitle to="/list-editor">Čo nakúpiť</HomeTitle>
      </div>
    );
  }

  return (
    <div>
      <br />
      <LoginLink to="/login">{t("auth.accessPrompt")}</LoginLink>
      <br />
      <br />
      <LoginSubtitle to="/login">{t("auth.login")}</LoginSubtitle>
    </div>
  );
}

export default HomePage;
