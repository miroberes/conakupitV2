import React from "react";
import styled from "styled-components";
import NavigationItems from "../navigation/NavigationItems";
import SideMenuToggle from "../navigation/SideMenuToggle";
const StyledHeader = styled.header`
  margin: 0 auto;
  padding: 0 16px;
`;

const HidingNavigation = styled.div`
  @media (max-width: 499px) {
    display: none;
  }
`;

function Header({ isAuthenticated, toggleSideMenu }) {
  return (
    <StyledHeader>
      <HidingNavigation>
        <NavigationItems isAuthenticated={isAuthenticated} />
      </HidingNavigation>
      <SideMenuToggle clicked={toggleSideMenu} />
    </StyledHeader>
  );
}

export default Header;
