import React, { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Dropdown from "../ui/Dropdown";

const LanguageSwitcherLi = styled.li`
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

const STORAGE_KEY = "language";

function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const changeLanguage = (lang) => {
    i18n.changeLanguage(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // storage unavailable — language still switches for this session, just doesn't persist
    }
    setOpen(false);
  };

  return (
    <LanguageSwitcherLi ref={ref}>
      <Trigger type="button" onClick={() => setOpen((prev) => !prev)}>
        🌐 {i18n.language.toUpperCase()}
      </Trigger>
      {open && (
        <Dropdown>
          <button type="button" onClick={() => changeLanguage("sk")}>
            {t("languageSwitcher.slovak")}
          </button>
          <button type="button" onClick={() => changeLanguage("en")}>
            {t("languageSwitcher.english")}
          </button>
        </Dropdown>
      )}
    </LanguageSwitcherLi>
  );
}

export default LanguageSwitcher;
