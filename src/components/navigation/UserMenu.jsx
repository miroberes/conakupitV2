import React, { useState, useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import avatarIcon from "../../assets/avatarIcon.svg";
import logoutIcon from "../../assets/logoutIcon.png";

const UserMenuLi = styled.li`
  position: relative;

  @media (min-width: 500px) {
    margin-left: auto;
  }

  figure {
    display: grid;
    margin: 0;
    cursor: pointer;
    padding-top: 10px;
  }

  img.avatar {
    max-height: 6vmin;
    min-height: 40px;
    width: auto;
    align-self: center;
    justify-self: center;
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

  a {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    text-decoration: none;
    color: ${(props) => props.theme.mainGray};

    &:hover {
      color: ${(props) => props.theme.mainDark};
    }

    img {
      height: 20px;
      width: auto;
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
      <figure onClick={() => setOpen((prev) => !prev)}>
        <img className="avatar" src={avatarIcon} alt={nickname} />
        <figcaption>{nickname}</figcaption>
      </figure>
      {open && (
        <Dropdown>
          <NavLink
            to="/logout"
            onClick={() => {
              setOpen(false);
              close && close();
            }}
          >
            <img src={logoutIcon} alt={t("userMenu.logout")} />
            {t("userMenu.logout")}
          </NavLink>
        </Dropdown>
      )}
    </UserMenuLi>
  );
}

export default UserMenu;
