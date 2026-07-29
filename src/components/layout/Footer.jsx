import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";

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
  const { t } = useTranslation();
  return (
    <StyledFooter>
      <Version>
        {t("footer.version", {
          version: import.meta.env.VITE_APP_VERSION || "",
        })}
      </Version>
    </StyledFooter>
  );
}

export default Footer;
