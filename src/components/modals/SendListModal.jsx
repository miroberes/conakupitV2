import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Modal from "../ui/Modal";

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

const ConfirmPrompt = styled.p`
  margin: 0;
  font-size: 0.95rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.text};
`;

const ConfirmEmail = styled.p`
  margin: 0;
  font-size: 0.85rem;
  color: ${(props) => props.theme.colors.textMuted};
`;

const ConfirmButtons = styled.div`
  display: flex;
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

function SendListModal({ listName, onSend, onLookupInvitee, onClose }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [pendingInvitee, setPendingInvitee] = useState(null);
  const [localError, setLocalError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const handleLookup = async () => {
    if (!email.trim()) return;
    setLocalError(null);
    setSubmitting(true);
    try {
      const invitee = await onLookupInvitee(email.trim());
      setPendingInvitee(invitee);
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleBack = () => {
    setPendingInvitee(null);
    setLocalError(null);
  };

  const handleConfirm = async () => {
    setLocalError(null);
    setSubmitting(true);
    try {
      await onSend(pendingInvitee.email);
      setEmail("");
      setPendingInvitee(null);
      setSent(true);
    } catch (err) {
      setPendingInvitee(null);
      setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  let body;
  if (sent) {
    body = <SuccessText>{t("list.sendSuccess")}</SuccessText>;
  } else if (pendingInvitee) {
    body = (
      <Field>
        <ConfirmPrompt>
          {t("share.confirmSendPrompt", {
            nickname: pendingInvitee.nickname || pendingInvitee.email,
          })}
        </ConfirmPrompt>
        {pendingInvitee.nickname && (
          <ConfirmEmail>{pendingInvitee.email}</ConfirmEmail>
        )}
        {localError && <ErrorText>{localError}</ErrorText>}
        <ConfirmButtons>
          <Button
            visible
            btnType="ghost"
            clicked={handleBack}
            disabled={submitting}
          >
            {t("common.back")}
          </Button>
          <Button visible clicked={handleConfirm} disabled={submitting}>
            {t("share.confirmSendCta")}
          </Button>
        </ConfirmButtons>
      </Field>
    );
  } else {
    body = (
      <Field>
        <Input
          type="email"
          placeholder={t("common.emailPlaceholder")}
          value={email}
          inputChanged={(e) => setEmail(e.target.value)}
        />
        {localError && <ErrorText>{localError}</ErrorText>}
        <Button visible clicked={handleLookup} disabled={submitting}>
          {t("share.sendInvite")}
        </Button>
      </Field>
    );
  }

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

      {body}
    </Modal>
  );
}

export default SendListModal;
