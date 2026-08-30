import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Modal from "../ui/Modal";
import { toUserMessage } from "../../utils/errorMessage";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 4px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const Subtitle = styled.p`
  margin: 0 0 16px;
  font-size: 0.88rem;
  color: ${(props) => props.theme.colors.textMuted};
`;

const Field = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const ErrorText = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0;
`;

const SuccessText = styled.p`
  font-size: 0.9rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.fresh};
  margin: 0;
`;

const CloseRow = styled.div`
  display: flex;
  justify-content: flex-end;
`;

const ConfirmPrompt = styled.p`
  color: ${(props) => props.theme.colors.text};
  font-size: 0.92rem;
  margin: 0;
`;

const ConfirmButtons = styled.div`
  display: flex;
  justify-content: space-between;
  gap: 10px;
`;

function SendListModal({ listName, onSend, onClose }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [pendingEmail, setPendingEmail] = useState(null);
  const [localError, setLocalError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const handleContinue = () => {
    const v = email.trim();
    if (!v) return;
    setLocalError(null);
    setPendingEmail(v);
  };

  const handleBack = () => {
    setPendingEmail(null);
    setLocalError(null);
  };

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await onSend(pendingEmail);
      setEmail("");
      setPendingEmail(null);
      setSent(true);
    } catch (err) {
      setLocalError(toUserMessage(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      onClose={onClose}
      footer={
        <CloseRow>
          <Button visible btnType="ghost" clicked={onClose}>
            {t("common.close")}
          </Button>
        </CloseRow>
      }
    >
      <Title>{t("list.send")}</Title>
      <Subtitle>{t("list.sendSubtitle", { name: listName })}</Subtitle>

      {sent ? (
        <SuccessText>{t("list.sendSuccess")}</SuccessText>
      ) : (
        <Field>
          {pendingEmail ? (
            <>
              <ConfirmPrompt>
                {t("share.confirmSendPrompt", { email: pendingEmail })}
              </ConfirmPrompt>
              {localError && <ErrorText>{localError}</ErrorText>}
              <ConfirmButtons>
                <Button visible btnType="ghost" clicked={handleBack}>
                  {t("common.back")}
                </Button>
                <Button visible clicked={handleConfirm} disabled={submitting}>
                  {t("share.confirmSendCta")}
                </Button>
              </ConfirmButtons>
            </>
          ) : (
            <>
              <Input
                type="email"
                placeholder={t("common.emailPlaceholder")}
                value={email}
                inputChanged={(e) => setEmail(e.target.value)}
              />
              {localError && <ErrorText>{localError}</ErrorText>}
              <Button visible clicked={handleContinue} disabled={submitting}>
                {t("share.sendInvite")}
              </Button>
            </>
          )}
        </Field>
      )}
    </Modal>
  );
}

export default SendListModal;
