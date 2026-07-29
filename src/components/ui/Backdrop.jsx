import React from "react";
import styled from "styled-components";

const StyledBackdrop = styled.div`
  width: 100%;
  height: 100%;
  position: fixed;
  z-index: 100;
  left: 0;
  top: 0;
  background-color: rgba(20, 19, 18, 0.4);

  @media (min-width: 500px) {
    display: none;
  }
`;

function Backdrop({ clicked }) {
  return <StyledBackdrop onClick={clicked} />;
}

export default Backdrop;
