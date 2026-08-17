import { Fragment, useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import { ChevronIcon } from "../ui/icons";
import groupSendItemsByCategoryName from "./groupSendItemsByCategoryName";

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
  border-bottom: 1px solid ${(props) => props.theme.colors.border};

  &:last-child {
    border-bottom: none;
  }
`;

const InviteHeaderRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
`;

const InviteInfo = styled.div`
  min-width: 0;
  flex: 1;
`;

const InviteInfoButton = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
  background: none;
  border: none;
  padding: 0;
  margin: 0;
  cursor: pointer;
  font: inherit;
  text-align: left;
  color: inherit;

  svg {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }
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

const InvitePreview = styled.div`
  padding: 0 12px 12px 34px;
`;

const PreviewGroupLabel = styled.div`
  font-size: 0.78rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
  margin-top: 8px;

  &:first-child {
    margin-top: 0;
  }
`;

const PreviewItem = styled.div`
  font-size: 0.88rem;
  color: ${(props) => props.theme.colors.text};
  padding: 2px 0;
`;

function IncomingListSends({ sends, respondingId, onAccept, onDecline }) {
  const { t } = useTranslation();
  const [expandedSendIds, setExpandedSendIds] = useState(() => new Set());

  if (!sends || sends.length === 0) return null;

  const toggleExpanded = (sendId) => {
    setExpandedSendIds((prev) => {
      const next = new Set(prev);
      if (next.has(sendId)) {
        next.delete(sendId);
      } else {
        next.add(sendId);
      }
      return next;
    });
  };

  return (
    <Wrapper>
      <SectionLabel>{t("listSends.pendingTitle")}</SectionLabel>
      {sends.map((send) => {
        const hasItems = Boolean(send.items && send.items.length > 0);
        const isOpen = hasItems && expandedSendIds.has(send.id);
        const infoText = (
          <InviteInfo>
            <InviteListName>{String(send.listName)}</InviteListName>
            <InviteFrom>
              {t("listSends.from", { nickname: String(send.fromNickname) })}
            </InviteFrom>
          </InviteInfo>
        );

        return (
          <InviteRow key={send.id}>
            <InviteHeaderRow>
              {hasItems ? (
                <InviteInfoButton
                  type="button"
                  $open={isOpen}
                  onClick={() => toggleExpanded(send.id)}
                  aria-expanded={isOpen}
                >
                  <ChevronIcon />
                  {infoText}
                </InviteInfoButton>
              ) : (
                infoText
              )}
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
            </InviteHeaderRow>
            {isOpen && (
              <InvitePreview>
                {groupSendItemsByCategoryName(
                  send.items,
                  t("catalog.uncategorized"),
                ).map(({ categoryName, entries }) => (
                  <Fragment key={categoryName}>
                    <PreviewGroupLabel>
                      {`${categoryName} (${entries.length})`}
                    </PreviewGroupLabel>
                    {entries.map((text, index) => (
                      <PreviewItem key={`${index}:${text}`}>{text}</PreviewItem>
                    ))}
                  </Fragment>
                ))}
              </InvitePreview>
            )}
          </InviteRow>
        );
      })}
    </Wrapper>
  );
}

export default IncomingListSends;
