import React from 'react';
import styled from 'styled-components';

const StyledIconButton = styled.div`
  display: inline-block;
  cursor: pointer;
`;

function IconButton({ clicked, icon, altName }) {
  return (
    <StyledIconButton onClick={clicked}>
      <img src={icon} alt={altName} />
    </StyledIconButton>
  );
}

export default IconButton;
