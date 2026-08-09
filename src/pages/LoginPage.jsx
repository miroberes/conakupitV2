import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useAuth } from "../contexts/AuthContext";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import Spinner from "../components/ui/Spinner";

const AuthWrapper = styled.div`
  max-width: 320px;
  margin: 48px auto;
  padding: 0 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const ActionRow = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: center;
  margin-top: 4px;
`;

const StyledPasswordResetModal = styled.div`
  max-width: 320px;
  margin: 48px auto;
  padding: 0 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  color: ${(props) => props.theme.colors.text};
`;

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
  text-align: center;
`;

const Prompt = styled.p`
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.textMuted};
  margin: 0;
  text-align: center;
`;

const ErrorText = styled.div`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
`;

const MigrationHint = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0;
  text-align: center;
`;

function LoginPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const {
    user,
    loading,
    authError,
    showMigrationNotice,
    passwordResetSent,
    login,
    signup,
    resetPassword,
    clearAuthError,
  } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [isSigningUp, setIsSigningUp] = useState(false);
  const [isShownPasswordResetModal, setIsShownPasswordResetModal] =
    useState(false);

  useEffect(() => {
    if (user) {
      navigate("/list-editor");
    }
  }, [user, navigate]);

  const submitHandler = async (event) => {
    event.preventDefault();
    if (isSigningUp) {
      await signup(email, password, nickname);
    } else {
      await login(email, password);
    }
  };

  const showPasswordResetModalHandler = () => {
    clearAuthError();
    setIsShownPasswordResetModal(true);
  };

  const hidePasswordResetModalHandler = () => {
    setIsShownPasswordResetModal(false);
    clearAuthError();
  };

  const submitButtonCaption = isSigningUp ? t("auth.signup") : t("auth.login");
  const switchModeCaption = isSigningUp
    ? t("auth.switchToLogin")
    : t("auth.switchToSignup");

  const errorEl = authError ? (
    <ErrorText>{t("common.errorPrefix", { message: authError })}</ErrorText>
  ) : null;

  if (loading) return <Spinner />;

  if (isShownPasswordResetModal) {
    return (
      <StyledPasswordResetModal>
        <Title>{t("auth.resetTitle")}</Title>
        {!passwordResetSent ? (
          <>
            {errorEl}
            <Prompt>{t("auth.resetInstructions")}</Prompt>
            <Input
              type="email"
              placeholder={t("common.emailPlaceholder")}
              value={email}
              inputChanged={(e) => setEmail(e.target.value)}
            />
            <Button visible clicked={() => resetPassword(email)}>
              {t("auth.createNewPassword")}
            </Button>
            <Button
              visible
              btnType="ghost"
              clicked={hidePasswordResetModalHandler}
            >
              {t("auth.backToLogin")}
            </Button>
          </>
        ) : (
          <>
            <Prompt>{t("auth.resetLinkSent", { email })}</Prompt>
            <Button
              visible
              btnType="ghost"
              clicked={hidePasswordResetModalHandler}
            >
              {t("auth.backToLogin")}
            </Button>
          </>
        )}
      </StyledPasswordResetModal>
    );
  }

  return (
    <AuthWrapper>
      {errorEl}
      <Form onSubmit={submitHandler}>
        <Input
          type="email"
          placeholder={t("common.emailPlaceholder")}
          value={email}
          inputChanged={(e) => setEmail(e.target.value)}
        />
        <Input
          type="password"
          placeholder={t("auth.passwordPlaceholder")}
          value={password}
          inputChanged={(e) => setPassword(e.target.value)}
        />
        {isSigningUp && (
          <Input
            type="text"
            placeholder={t("nickname.placeholder")}
            value={nickname}
            inputChanged={(e) => setNickname(e.target.value)}
          />
        )}
        <Button visible type="submit">
          {submitButtonCaption}
        </Button>
      </Form>
      <ActionRow>
        <Button
          visible
          btnType="ghost"
          clicked={() => {
            clearAuthError();
            setIsSigningUp((prev) => !prev);
          }}
        >
          {switchModeCaption}
        </Button>
        {showMigrationNotice && (
          <>
            {/* Deliberately a fixed, generic string for all three
                migration-hint error codes (invalid-credential,
                wrong-password, user-not-found) — never the raw Firebase
                error message, which can differ per code and disclose
                whether an account exists for the given email. */}
            <MigrationHint>{t("auth.invalidCredentials")}</MigrationHint>
            <MigrationHint>{t("auth.migrationLoginError")}</MigrationHint>
          </>
        )}
        <Button visible btnType="ghost" clicked={showPasswordResetModalHandler}>
          {t("auth.forgotPassword")}
        </Button>
      </ActionRow>
    </AuthWrapper>
  );
}

export default LoginPage;
