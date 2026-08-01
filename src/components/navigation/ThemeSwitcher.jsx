import React, { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Dropdown from "../ui/Dropdown";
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

const OPTIONS = [
  { value: "system", emoji: "🖥️", labelKey: "themeSwitcher.system" },
  { value: "light", emoji: "☀️", labelKey: "themeSwitcher.light" },
  { value: "dark", emoji: "🌙", labelKey: "themeSwitcher.dark" },
];

function ThemeSwitcher() {
  const { t } = useTranslation();
  const { scheme, preference, setPreference } = useColorScheme();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const triggerEmoji = scheme === "dark" ? "🌙" : "☀️";

  return (
    <ThemeSwitcherLi ref={ref}>
      <Trigger
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t("nav.theme")}
        title={t("nav.theme")}
      >
        {triggerEmoji}
      </Trigger>
      {open && (
        <Dropdown>
          {OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-current={option.value === preference}
              onClick={() => {
                setPreference(option.value);
                setOpen(false);
              }}
            >
              {option.emoji} {t(option.labelKey)}
              {option.value === preference ? " ✓" : ""}
            </button>
          ))}
        </Dropdown>
      )}
    </ThemeSwitcherLi>
  );
}

export default ThemeSwitcher;
