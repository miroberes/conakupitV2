import React from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";

const NavigationItemLi = styled.li`
  display: flex;
  align-items: center;

  a {
    text-decoration: none;
    color: ${(props) => props.theme.colors.textMuted};
    font-size: 0.9rem;
    font-weight: 500;
    padding: 10px 0;
  }

  a:hover,
  a.active {
    color: ${(props) => props.theme.colors.ink};
  }
`;

function NavigationItem({ clicked, link, caption }) {
  return (
    <NavigationItemLi>
      <NavLink onClick={clicked} to={link}>
        {caption}
      </NavLink>
    </NavigationItemLi>
  );
}

export default NavigationItem;
