import React, { useState, useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import avatarIcon from "../../assets/avatarIcon.svg";
import { LogoutIcon } from "../ui/icons";
import Dropdown from "../ui/Dropdown";
import NotificationDot from "../ui/NotificationDot";
import UnreadNotesList from "./UnreadNotesList";

const UserMenuLi = styled.li`
  position: relative;
`;

const Trigger = styled.button`
  position: relative;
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

function UserMenu({ user, close, unreadNoteItems = [], onSelectUnreadItem }) {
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

  const handleSelectUnreadItem = (entry) => {
    onSelectUnreadItem(entry);
    setOpen(false);
    close && close();
  };

  return (
    <UserMenuLi ref={ref}>
      <Trigger type="button" onClick={() => setOpen((prev) => !prev)}>
        <img src={avatarIcon} alt="" />
        {nickname}
        {unreadNoteItems.length > 0 && (
          <NotificationDot data-testid="unread-dot" />
        )}
      </Trigger>
      {open && (
        <Dropdown>
          <UnreadNotesList
            items={unreadNoteItems}
            onSelect={handleSelectUnreadItem}
          />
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
