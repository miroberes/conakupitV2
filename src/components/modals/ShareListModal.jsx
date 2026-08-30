import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Modal from "../ui/Modal";
import { useUserNicknames } from "../../hooks/useUserNicknames";
import { useOutgoingListInvites } from "../../hooks/useOutgoingListInvites";
import { toUserMessage } from "../../utils/errorMessage";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 16px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const Field = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const MembersList = styled.div`
  margin-top: 20px;
  display: flex;
  flex-direction: column;
`;

const MembersHeading = styled.div`
  font-size: 0.88rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
  margin-bottom: 6px;
`;

const MemberRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 0;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const MemberNickname = styled.span`
  color: ${(props) => props.theme.colors.text};
  font-size: 0.88rem;
`;

const ErrorText = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0;
`;

const RemoveBtn = styled.button`
  background: none;
  border: none;
  cursor: pointer;
  color: ${(props) => props.theme.colors.danger};
  font-size: 0.82rem;
  font-weight: 600;
  padding: 2px 6px;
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

const PendingInvites = styled.div`
  margin-top: 20px;
  display: flex;
  flex-direction: column;
`;

const PendingTitle = styled.div`
  font-size: 0.88rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
  margin-bottom: 6px;
`;

const PendingRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 0;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
  color: ${(props) => props.theme.colors.text};
  font-size: 0.88rem;
`;

function ShareListModal({
  listId,
  listData,
  ownerId,
  onShare,
  onRemoveShare,
  onRevokeInvite,
  onClose,
}) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [pendingEmail, setPendingEmail] = useState(null);
  const [localError, setLocalError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const memberUids = listData?.sharedWith
    ? Object.keys(listData.sharedWith)
    : [];
  const nicknames = useUserNicknames(memberUids);
  const outgoingInvites = useOutgoingListInvites(listId);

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
      await onShare(listId, pendingEmail);
      setEmail("");
      setPendingEmail(null);
    } catch (err) {
      setLocalError(toUserMessage(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (uid) => {
    setLocalError(null);
    try {
      await onRemoveShare(listId, uid);
    } catch (err) {
      setLocalError(toUserMessage(err, t));
    }
  };

  const handleRevoke = async (inviteId) => {
    try {
      await onRevokeInvite(inviteId);
    } catch (err) {
      setLocalError(toUserMessage(err, t));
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
      <Title>{t("list.share")}</Title>

      <Field>
        {pendingEmail ? (
          <>
            <ConfirmPrompt>
              {t("share.confirmSharePrompt", { email: pendingEmail })}
            </ConfirmPrompt>
            {localError && <ErrorText>{localError}</ErrorText>}
            <ConfirmButtons>
              <Button visible btnType="ghost" clicked={handleBack}>
                {t("common.back")}
              </Button>
              <Button visible clicked={handleConfirm} disabled={submitting}>
                {t("share.confirmShareCta")}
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
              {t("share.invite")}
            </Button>
          </>
        )}
      </Field>

      {memberUids.length > 0 && (
        <MembersList>
          <MembersHeading>{t("share.sharedWith")}</MembersHeading>
          {memberUids.map((uid) => (
            <MemberRow key={uid}>
              <MemberNickname>{nicknames[uid] ?? "…"}</MemberNickname>
              {uid !== ownerId && (
                <RemoveBtn onClick={() => handleRemove(uid)}>
                  {t("share.remove")}
                </RemoveBtn>
              )}
            </MemberRow>
          ))}
        </MembersList>
      )}

      {outgoingInvites.length > 0 && (
        <PendingInvites>
          <PendingTitle>{t("share.pendingInvitesTitle")}</PendingTitle>
          {outgoingInvites.map((inv) => (
            <PendingRow key={inv.id}>
              <span>{inv.toEmailKey}</span>
              <Button
                visible
                btnType="ghost"
                clicked={() => handleRevoke(inv.id)}
              >
                {t("share.revokeInvite")}
              </Button>
            </PendingRow>
          ))}
        </PendingInvites>
      )}
    </Modal>
  );
}

export default ShareListModal;
