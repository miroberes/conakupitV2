import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";

const Wrapper = styled.div`
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const SectionLabel = styled.div`
  padding: 18px 12px 8px;
  font-size: 0.88rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
`;

const InviteRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};

  &:last-child {
    border-bottom: none;
  }
`;

const InviteInfo = styled.div`
  min-width: 0;
  flex: 1;
`;

const InviteListName = styled.div`
  font-size: 0.92rem;
  font-weight: 500;
  color: ${(props) => props.theme.colors.text};
`;

const InviteFrom = styled.div`
  font-size: 0.8rem;
  color: ${(props) => props.theme.colors.textMuted};
`;

const InviteActions = styled.div`
  display: flex;
  gap: 8px;
  flex-shrink: 0;
`;

function IncomingListSends({ sends, respondingId, onAccept, onDecline }) {
  const { t } = useTranslation();

  if (!sends || sends.length === 0) return null;

  return (
    <Wrapper>
      <SectionLabel>{t("listSends.pendingTitle")}</SectionLabel>
      {sends.map((send) => (
        <InviteRow key={send.id}>
          <InviteInfo>
            <InviteListName>{String(send.listName)}</InviteListName>
            <InviteFrom>
              {t("listSends.from", { nickname: String(send.fromNickname) })}
            </InviteFrom>
          </InviteInfo>
          <InviteActions>
            <Button
              visible
              btnType="ghost"
              disabled={respondingId === send.id}
              clicked={() => onDecline(send.id)}
            >
              {t("listSends.decline")}
            </Button>
            <Button
              visible
              disabled={respondingId === send.id}
              clicked={() => onAccept(send)}
            >
              {t("listSends.accept")}
            </Button>
          </InviteActions>
        </InviteRow>
      ))}
    </Wrapper>
  );
}

export default IncomingListSends;
