import React, { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";

const LanguageSwitcherLi = styled.li`
  position: relative;

  figure {
    display: grid;
    margin: 0;
    cursor: pointer;
    padding-top: 10px;
  }

  figcaption {
    align-self: center;
    justify-self: center;
    color: ${(props) => props.theme.mainGray};
  }
`;

const Dropdown = styled.div`
  position: absolute;
  right: 0;
  top: 100%;
  background: white;
  border: 1px solid ${(props) => props.theme.thinGray};
  white-space: nowrap;
  z-index: 100;

  button {
    display: block;
    width: 100%;
    text-align: left;
    padding: 8px 12px;
    background: none;
    border: none;
    cursor: pointer;
    font: inherit;
    color: ${(props) => props.theme.mainGray};

    &:hover {
      color: ${(props) => props.theme.mainDark};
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
