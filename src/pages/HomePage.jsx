import React from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useAuth } from "../contexts/AuthContext";

const Wrapper = styled.div`
  max-width: 320px;
  margin: 64px auto;
  padding: 0 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  text-align: center;
`;

const Subtitle = styled(NavLink)`
  font-size: 0.95rem;
  text-decoration: none;
  color: ${(props) => props.theme.colors.textMuted};
  &:hover {
    color: ${(props) => props.theme.colors.ink};
  }
`;

const Title = styled(NavLink)`
  font-family: ${(props) => props.theme.font.display};
  font-weight: 700;
  font-size: 1.3rem;
  text-decoration: none;
  color: ${(props) => props.theme.colors.text};
  &:hover {
    color: ${(props) => props.theme.colors.ink};
  }
`;

function HomePage() {
  const { user } = useAuth();
  const { t } = useTranslation();

  if (user) {
    return (
      <Wrapper>
        <Subtitle to="/list-editor">{t("home.shoppingListLink")}</Subtitle>
        <Title to="/list-editor">Čo nakúpiť</Title>
      </Wrapper>
    );
  }

  return (
    <Wrapper>
      <Subtitle to="/login">{t("auth.accessPrompt")}</Subtitle>
      <Title to="/login">{t("auth.login")}</Title>
    </Wrapper>
  );
}

export default HomePage;
