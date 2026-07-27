import React from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";

const NavigationItemLi = styled.li`
  a {
    text-decoration: none;
    box-sizing: border-box;
    color: ${(props) => props.theme.mainGray};
    display: block;
    padding-top: 10px;
  }

  a:hover {
    color: ${(props) => props.theme.hoverGray};
    font-weight: bold;
  }

  a:active,
  a.active {
    color: ${(props) => props.theme.mainGray};
    font-weight: bold;
  }

  img {
    max-height: 6vmin;
    min-height: 40px;
    align-self: center;
    justify-self: center;
  }

  figure {
    display: grid;
    margin: 0;
  }

  figcaption {
    align-self: center;
    justify-self: center;
  }
`;

function NavigationItem({ clicked, link, icon, altText, caption }) {
  return (
    <NavigationItemLi>
      {link ? (
        <NavLink onClick={clicked} to={link}>
          <figure>
            <img src={icon} alt={altText} />
            {caption ? <figcaption>{caption}</figcaption> : null}
          </figure>
        </NavLink>
      ) : (
        <figure onClick={clicked}>
          <img src={icon} alt={altText} />
          {caption ? <figcaption>{caption}</figcaption> : null}
        </figure>
      )}
    </NavigationItemLi>
  );
}

export default NavigationItem;
