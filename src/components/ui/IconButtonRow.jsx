import React from 'react';
import styled from 'styled-components';

const StyledIconButtonRow = styled.div`
  text-align: end;
  width: 110px;
  @media (max-width: 499px) {
    width: 78px;
  }
`;

function IconButtonRow({ children }) {
  return <StyledIconButtonRow>{children}</StyledIconButtonRow>;
}

export default IconButtonRow;
