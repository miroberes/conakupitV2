import React, { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";

const LanguageSwitcherLi = styled.li`
  position: relative;

  figure {
    display: flex;
    align-items: center;
    margin: 0;
    padding: 6px 4px;
    cursor: pointer;
  }

  figcaption {
    font-size: 0.9rem;
    font-weight: 500;
    color: ${(props) => props.theme.colors.textMuted};
  }

  &:hover figcaption {
    color: ${(props) => props.theme.colors.text};
  }
`;

const Dropdown = styled.div`
  position: absolute;
  right: 0;
  top: 100%;
  margin-top: 4px;
  background: ${(props) => props.theme.colors.surface};
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.md};
  box-shadow: ${(props) => props.theme.shadow};
  white-space: nowrap;
  z-index: 100;
  overflow: hidden;

  button {
    display: block;
    width: 100%;
    text-align: left;
    padding: 10px 14px;
    background: none;
    border: none;
    cursor: pointer;
    font: inherit;
    font-size: 0.88rem;
    color: ${(props) => props.theme.colors.textMuted};

    &:hover {
      background: ${(props) => props.theme.colors.surfaceSunken};
      color: ${(props) => props.theme.colors.text};
    }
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
      <figure onClick={() => setOpen((prev) => !prev)}>
        <figcaption>🌐 {i18n.language.toUpperCase()}</figcaption>
      </figure>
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
