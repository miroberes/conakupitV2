import styled from "styled-components";
import { useTranslation } from "react-i18next";

const Wrapper = styled.div`
  max-width: 320px;
  margin: 64px auto;
  padding: 0 16px;
  text-align: center;
  font-family: ${(props) => props.theme.font.body};
`;

const Title = styled.h1`
  font-family: ${(props) => props.theme.font.display};
  font-weight: 700;
  font-size: 1.3rem;
  color: ${(props) => props.theme.colors.text};
  margin: 0 0 8px;
`;

const Body = styled.p`
  color: ${(props) => props.theme.colors.textMuted};
  margin: 0;
`;

function MaintenancePage() {
  const { t } = useTranslation();

  return (
    <Wrapper>
      <Title>{t("maintenance.title")}</Title>
      <Body>{t("maintenance.body")}</Body>
    </Wrapper>
  );
}

export default MaintenancePage;
