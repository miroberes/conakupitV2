import React from 'react';
import styled from 'styled-components';

const StyledIconButton = styled.div`
  display: inline-block;
  cursor: pointer;
`;

const StyledImg = styled.img`
  height: 36px;
  width: auto;
  @media (max-width: 499px) {
    height: 24px;
  }
`;

function IconButton({ clicked, icon, altName }) {
  return (
    <StyledIconButton onClick={clicked}>
      <StyledImg src={icon} alt={altName} />
    </StyledIconButton>
  );
}

export default IconButton;
