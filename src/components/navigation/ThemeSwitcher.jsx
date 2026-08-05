import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "../../contexts/ColorSchemeContext";

const ThemeSwitcherLi = styled.li`
  position: relative;
`;

const Trigger = styled.button`
  display: flex;
  align-items: center;
  padding: 6px 4px;
  border: none;
  background: none;
  cursor: pointer;
  font: inherit;
  font-size: 0.9rem;
  font-weight: 500;
  color: ${(props) => props.theme.colors.textMuted};

  &:hover {
    color: ${(props) => props.theme.colors.text};
  }

  &:focus-visible {
    outline: 2px solid ${(props) => props.theme.colors.ink};
    outline-offset: 2px;
  }
`;

function ThemeSwitcher() {
  const { t } = useTranslation();
  const { scheme, setPreference } = useColorScheme();

  const isDark = scheme === "dark";

  return (
    <ThemeSwitcherLi>
      <Trigger
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label={t("nav.theme")}
        title={t("nav.theme")}
        onClick={() => setPreference(isDark ? "light" : "dark")}
      >
        {isDark ? "🌙" : "☀️"}
      </Trigger>
    </ThemeSwitcherLi>
  );
}

export default ThemeSwitcher;
