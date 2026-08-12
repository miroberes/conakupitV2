import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import { useNicknameClaim } from "../hooks/useNicknameClaim";

const Wrapper = styled.div`
  max-width: 320px;
  margin: 64px auto;
  padding: 0 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-family: ${(props) => props.theme.font.body};
`;

const Title = styled.h1`
  font-family: ${(props) => props.theme.font.display};
  font-weight: 700;
  font-size: 1.3rem;
  color: ${(props) => props.theme.colors.text};
  margin: 0 0 8px;
  text-align: center;
`;

const Body = styled.p`
  color: ${(props) => props.theme.colors.textMuted};
  margin: 0;
  text-align: center;
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const ErrorText = styled.div`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
`;

function NicknameGatePage() {
  const { t } = useTranslation();
  const { nickname, setNickname, error, submitting, submit } =
    useNicknameClaim();

  const handleSubmit = (event) => {
    event.preventDefault();
    submit();
  };

  return (
    <Wrapper>
      <Title>{t("nickname.gateTitle")}</Title>
      <Body>{t("nickname.gateBody")}</Body>
      <Form onSubmit={handleSubmit}>
        {error && <ErrorText>{error}</ErrorText>}
        <Input
          type="text"
          placeholder={t("nickname.placeholder")}
          value={nickname}
          inputChanged={(e) => setNickname(e.target.value)}
        />
        <Button visible type="submit" disabled={submitting}>
          {t("nickname.gateSubmit")}
        </Button>
      </Form>
    </Wrapper>
  );
}

export default NicknameGatePage;
