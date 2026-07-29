import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";

const Version = styled.div`
  font-size: 0.7rem;
  color: ${(props) => props.theme.colors.textMuted};
`;

const StyledFooter = styled.footer`
  padding: 20px 0 24px;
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
