import React from "react";
import styled from "styled-components";

const Version = styled.div`
  font-style: italic;
  font-size: xx-small;
  background: ${(props) => props.theme.lightGray};
`;

const StyledFooter = styled.footer`
  margin-top: 20px;
  text-align: center;
`;

function Footer() {
  return (
    <StyledFooter>
      <Version>{`ver. ${import.meta.env.VITE_APP_VERSION || ""}`}</Version>
    </StyledFooter>
  );
}

export default Footer;
