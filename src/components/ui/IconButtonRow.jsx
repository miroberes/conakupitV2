import React from 'react';
import styled from 'styled-components';

const StyledIconButtonRow = styled.div`
  text-align: end;
  width: 95px;
`;

function IconButtonRow({ children }) {
  return <StyledIconButtonRow>{children}</StyledIconButtonRow>;
}

export default IconButtonRow;
