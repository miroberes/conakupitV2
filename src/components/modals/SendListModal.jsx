import { useEffect, useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Modal from "../ui/Modal";

const SEND_SUCCESS_CLOSE_DELAY_MS = 1200;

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

function SendListModal({ listName, onSend, onClose }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [localError, setLocalError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!sent) return undefined;
    const timer = setTimeout(onClose, SEND_SUCCESS_CLOSE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [sent, onClose]);

  const handleSend = async () => {
    if (!email.trim()) return;
    setLocalError(null);
    setSubmitting(true);
    try {
      await onSend(email.trim());
      setEmail("");
      setSent(true);
    } catch (err) {
      setLocalError(err.message);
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
          <Input
            type="email"
            placeholder={t("common.emailPlaceholder")}
            value={email}
            inputChanged={(e) => setEmail(e.target.value)}
          />
          {localError && <ErrorText>{localError}</ErrorText>}
          <Button visible clicked={handleSend} disabled={submitting}>
            {t("share.sendInvite")}
          </Button>
        </Field>
      )}
    </Modal>
  );
}

export default SendListModal;
