import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { MenuIcon } from "../ui/icons";
import NotificationDot from "../ui/NotificationDot";

const StyledSideMenuToggle = styled.button`
  position: relative;
  display: none;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: none;
  border-radius: ${(props) => props.theme.radius.sm};
  background: transparent;
  color: ${(props) => props.theme.colors.text};
  cursor: pointer;

  svg {
    width: 20px;
    height: 20px;
  }

  &:hover {
    background: ${(props) => props.theme.colors.surfaceSunken};
  }

  &:focus-visible {
    outline: 2px solid ${(props) => props.theme.colors.ink};
    outline-offset: 1px;
  }

  @media (max-width: 499px) {
    display: flex;
  }
`;

function SideMenuToggle({ clicked, hasUnreadNotes }) {
  const { t } = useTranslation();
  return (
    <StyledSideMenuToggle
      type="button"
      onClick={clicked}
      aria-label={t("nav.menu")}
      title={t("nav.menu")}
    >
      <MenuIcon />
      {hasUnreadNotes && <NotificationDot data-testid="unread-dot" />}
    </StyledSideMenuToggle>
  );
}

export default SideMenuToggle;
