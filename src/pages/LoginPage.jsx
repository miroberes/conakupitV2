import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useAuth } from "../contexts/AuthContext";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import Spinner from "../components/ui/Spinner";

const AuthWrapper = styled.div`
  margin: 20px auto;
  width: 80%;
  text-align: center;
  padding: 10px;
  box-sizing: border-box;
`;

const StyledPasswordResetModal = styled.div`
  color: ${(props) => props.theme.mainDark};
  margin: 10px auto;
  padding: 15px;
  text-align: center;
  border: 1px solid darkgray;
  box-sizing: border-box;

  @media (max-width: 700px) {
    margin: 10px;
  }
`;

const ErrorText = styled.div`
  padding: 15px;
  font-weight: bold;
  color: ${(props) => props.theme.error};
`;

function LoginPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const {
    user,
    loading,
    authError,
    passwordResetSent,
    login,
    signup,
    resetPassword,
    clearAuthError,
  } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
      await signup(email, password);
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
  const switchAuthModeCaption = isSigningUp
    ? t("auth.login")
    : t("auth.signup");

  const errorEl = authError ? (
    <ErrorText>{t("common.errorPrefix", { message: authError })}</ErrorText>
  ) : null;

  if (loading) return <Spinner />;

  if (isShownPasswordResetModal) {
    return (
      <StyledPasswordResetModal>
        {!passwordResetSent ? (
          <>
            {errorEl}
            <div>{t("auth.resetInstructions")}</div>
            <Input
              type="email"
              placeholder={t("common.emailPlaceholder")}
              value={email}
              inputChanged={(e) => setEmail(e.target.value)}
            />
            <Button
              visible
              clicked={() => resetPassword(email)}
              btnType="plain"
            >
              {t("auth.createNewPassword")}
            </Button>
            <Button
              visible
              clicked={hidePasswordResetModalHandler}
              btnType="plain"
            >
              {t("auth.backToLogin")}
            </Button>
          </>
        ) : (
          <>
            {t("auth.resetLinkSent", { email })}
            <Button
              visible
              clicked={hidePasswordResetModalHandler}
              btnType="plain"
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
      <form onSubmit={submitHandler}>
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
        <Button visible btnType="plain">
          {submitButtonCaption}
        </Button>
      </form>
      <Button
        visible
        clicked={() => setIsSigningUp((prev) => !prev)}
        btnType="warning"
      >
        {t("auth.switchToPrefix")} {switchAuthModeCaption}
      </Button>
      <Button visible clicked={showPasswordResetModalHandler} btnType="plain">
        {t("auth.forgotPassword")}
      </Button>
    </AuthWrapper>
  );
}

export default LoginPage;
