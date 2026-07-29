import React, { useState, useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import avatarIcon from "../../assets/avatarIcon.svg";
import { LogoutIcon } from "../ui/icons";

const UserMenuLi = styled.li`
  position: relative;
`;

const Trigger = styled.button`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 4px;
  border: none;
  background: none;
  cursor: pointer;
  font: inherit;
  font-size: 0.9rem;
  font-weight: 500;
  color: ${(props) => props.theme.colors.textMuted};

  img {
    width: 24px;
    height: 24px;
  }

  &:hover {
    color: ${(props) => props.theme.colors.text};
  }

  &:focus-visible {
    outline: 2px solid ${(props) => props.theme.colors.ink};
    outline-offset: 2px;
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

  a {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 14px;
    text-decoration: none;
    font-size: 0.88rem;
    color: ${(props) => props.theme.colors.textMuted};

    &:hover {
      background: ${(props) => props.theme.colors.surfaceSunken};
      color: ${(props) => props.theme.colors.text};
    }

    svg {
      width: 16px;
      height: 16px;
    }
  }
`;

function UserMenu({ user, close }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const nickname = user.email.split("@")[0];

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <UserMenuLi ref={ref}>
      <Trigger type="button" onClick={() => setOpen((prev) => !prev)}>
        <img src={avatarIcon} alt="" />
        {nickname}
      </Trigger>
      {open && (
        <Dropdown>
          <NavLink
            to="/logout"
            onClick={() => {
              setOpen(false);
              close && close();
            }}
          >
            <LogoutIcon />
            {t("userMenu.logout")}
          </NavLink>
        </Dropdown>
      )}
    </UserMenuLi>
  );
}

export default UserMenu;
