import React from "react";
import styled from "styled-components";

const StyledSideMenuToggle = styled.div`
  width: 40px;
  height: 100%;
  box-sizing: border-box;
  cursor: pointer;
  margin: 0 5px 0 auto;

  div {
    height: 4px;
    margin: 5px;
    background-color: ${(props) => props.theme.mainDark};
  }

  @media (min-width: 500px) {
    display: none;
  }
`;

function SideMenuToggle({ clicked }) {
  return (
    <StyledSideMenuToggle onClick={clicked}>
      <div />
      <div />
      <div />
    </StyledSideMenuToggle>
  );
}

export default SideMenuToggle;
