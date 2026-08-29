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

const Row = styled.div`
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

const Info = styled.div`
  min-width: 0;
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
`;

const Actions = styled.div`
  display: flex;
  gap: 8px;
  flex-shrink: 0;
`;

function IncomingListInvites({ invites, onAccept, onDecline, respondingId }) {
  const { t } = useTranslation();

  if (!invites || invites.length === 0) return null;

  return (
    <Wrapper>
      <SectionLabel>{t("listInvites.pendingTitle")}</SectionLabel>
      {invites.map((inv) => (
        <Row key={inv.id}>
          <Info>
            {t("listInvites.from", {
              nickname: String(inv.fromNickname),
              listName: String(inv.listName),
            })}
          </Info>
          <Actions>
            <Button
              visible
              btnType="ghost"
              disabled={respondingId === inv.id}
              clicked={() => onDecline(inv.id)}
            >
              {t("listInvites.decline")}
            </Button>
            <Button
              visible
              disabled={respondingId === inv.id}
              clicked={() => onAccept(inv)}
            >
              {t("listInvites.accept")}
            </Button>
          </Actions>
        </Row>
      ))}
    </Wrapper>
  );
}

export default IncomingListInvites;
