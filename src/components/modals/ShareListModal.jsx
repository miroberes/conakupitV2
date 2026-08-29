import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Modal from "../ui/Modal";
import { useUserNicknames } from "../../hooks/useUserNicknames";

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

function ShareListModal({
  listId,
  listData,
  ownerId,
  onShare,
  onLookupInvitee,
  onRemoveShare,
  onClose,
}) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [pendingInvitee, setPendingInvitee] = useState(null);
  const [localError, setLocalError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const memberUids = listData?.sharedWith
    ? Object.keys(listData.sharedWith)
    : [];
  const nicknames = useUserNicknames(memberUids);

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
      await onShare(listId, pendingInvitee.email);
      setEmail("");
      setPendingInvitee(null);
    } catch (err) {
      setPendingInvitee(null);
      setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (uid) => {
    setLocalError(null);
    try {
      await onRemoveShare(listId, uid);
    } catch (err) {
      setLocalError(err.message);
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

      {pendingInvitee ? (
        <Field>
          <ConfirmPrompt>
            {t("share.confirmSharePrompt", {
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
              {t("share.confirmShareCta")}
            </Button>
          </ConfirmButtons>
        </Field>
      ) : (
        <Field>
          <Input
            type="email"
            placeholder={t("common.emailPlaceholder")}
            value={email}
            inputChanged={(e) => setEmail(e.target.value)}
          />
          {localError && <ErrorText>{localError}</ErrorText>}
          <Button visible clicked={handleLookup} disabled={submitting}>
            {t("share.invite")}
          </Button>
        </Field>
      )}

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
    </Modal>
  );
}

export default ShareListModal;
