import React, { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Input from "../ui/Input";

const Overlay = styled.div`
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  z-index: 2000;
  position: fixed;
  background-color: rgba(0, 0, 0, 0.7);
  padding-top: 2%;
`;

const ModalInner = styled.div`
  width: 95vw;
  max-width: 500px;
  position: relative;
  border-radius: 4px;
  margin: 0 auto;
  background-color: #ffffff;
  padding: 20px;
  box-sizing: border-box;
`;

const Title = styled.h3`
  margin: 0 0 15px 0;
  color: ${(props) => props.theme.mainDark};
`;

const MemberRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 5px 0;
  border-bottom: 1px solid ${(props) => props.theme.thinGray};
`;

const MemberEmail = styled.span`
  color: ${(props) => props.theme.mainGray};
  font-size: 14px;
`;

const ErrorText = styled.p`
  font-weight: bold;
  color: ${(props) => props.theme.error};
`;

const RemoveBtn = styled.button`
  background: none;
  border: none;
  cursor: pointer;
  color: ${(props) => props.theme.error};
  font-size: 13px;
  padding: 2px 6px;
`;

function ShareListModal({
  listId,
  listData,
  ownerId,
  onShare,
  onRemoveShare,
  onClose,
}) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [localError, setLocalError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const members = listData?.sharedWith
    ? Object.entries(listData.sharedWith).map(([uid, memberEmail]) => ({
        uid,
        email: memberEmail,
      }))
    : [];

  const handleShare = async () => {
    if (!email.trim()) return;
    setLocalError(null);
    setSubmitting(true);
    try {
      await onShare(listId, email.trim());
      setEmail("");
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Overlay onClick={onClose}>
      <ModalInner onClick={(e) => e.stopPropagation()}>
        <Title>{t("list.share")}</Title>

        <div>
          <Input
            type="email"
            placeholder={t("common.emailPlaceholder")}
            value={email}
            inputChanged={(e) => setEmail(e.target.value)}
          />
          {localError && <ErrorText>{localError}</ErrorText>}
          <Button visible clicked={handleShare} disabled={submitting}>
            {t("share.invite")}
          </Button>
        </div>

        {members.length > 0 && (
          <div style={{ marginTop: "15px" }}>
            <strong>{t("share.sharedWith")}</strong>
            {members.map((member) => (
              <MemberRow key={member.uid}>
                <MemberEmail>{member.email}</MemberEmail>
                {member.uid !== ownerId && (
                  <RemoveBtn onClick={() => onRemoveShare(listId, member.uid)}>
                    {t("share.remove")}
                  </RemoveBtn>
                )}
              </MemberRow>
            ))}
          </div>
        )}

        <Button visible clicked={onClose} style={{ marginTop: "10px" }}>
          {t("common.close")}
        </Button>
      </ModalInner>
    </Overlay>
  );
}

export default ShareListModal;
