import { useState } from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Button from "../ui/Button";

const Form = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid ${(props) => props.theme.colors.border};
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

const Error = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0;
`;

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 8px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const Prompt = styled.p`
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
  margin: 0;
`;

const SuccessText = styled.p`
  font-size: 0.9rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.fresh};
  margin: 0;
`;

const ListRows = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const ListRow = styled.button`
  display: block;
  width: 100%;
  text-align: left;
  border: none;
  border-radius: ${(props) => props.theme.radius.sm};
  padding: 10px 12px;
  cursor: pointer;
  font: inherit;
  font-size: 0.9rem;
  background: ${(props) =>
    props.$selected
      ? props.theme.colors.ink
      : props.theme.colors.surfaceSunken};
  color: ${(props) =>
    props.$selected ? props.theme.colors.surface : props.theme.colors.text};

  &:hover {
    background: ${(props) =>
      props.$selected
        ? props.theme.colors.inkHover
        : props.theme.colors.inkTint};
    color: ${(props) => (props.$selected ? props.theme.colors.surface : props.theme.colors.ink)};
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.7;
  }
`;

const OwnerTag = styled.span`
  font-weight: 400;
  opacity: 0.8;
`;

function MoveOrCopyItemToListForm({
  itemText,
  lists,
  currentUserId,
  ownerNicknames,
  canMove = true,
  onCopy,
  onMove,
  onCancel,
  onDone,
}) {
  const { t } = useTranslation();
  const [selectedListId, setSelectedListId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const runAction = async (mode, action) => {
    setSubmitting(true);
    setError(null);
    try {
      await action(selectedListId);
      const listName = lists.find((l) => l.id === selectedListId)?.listName;
      setResult({ mode, listName });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <Form role="group" aria-label={t("item.moveOrCopyModalTitle")}>
        <Title>{t("item.moveOrCopyModalTitle")}</Title>
        <SuccessText>
          {t(
            result.mode === "copy"
              ? "item.moveOrCopySuccessCopied"
              : "item.moveOrCopySuccessMoved",
            { list: result.listName },
          )}
        </SuccessText>
        <ButtonRow>
          <Button visible clicked={onDone}>
            {t("common.close")}
          </Button>
        </ButtonRow>
      </Form>
    );
  }

  return (
    <Form role="group" aria-label={t("item.moveOrCopyModalTitle")}>
      <Title>{t("item.moveOrCopyModalTitle")}</Title>
      <Prompt>
        <Trans i18nKey="item.moveOrCopyModalPrompt" values={{ itemText }}>
          Kopírovať alebo presunúť <strong>{{ itemText }}</strong> do zoznamu:
        </Trans>
      </Prompt>
      {lists.length === 0 ? (
        <>
          <Prompt>{t("item.moveOrCopyNoOtherLists")}</Prompt>
          <ButtonRow>
            <Button visible btnType="ghost" clicked={onCancel}>
              {t("common.cancel")}
            </Button>
          </ButtonRow>
        </>
      ) : (
        <>
          <ListRows>
            {lists.map((l) => (
              <ListRow
                key={l.id}
                type="button"
                $selected={selectedListId === l.id}
                aria-pressed={selectedListId === l.id}
                disabled={submitting}
                onClick={() => setSelectedListId(l.id)}
              >
                {l.listName}
                {l.ownerId !== currentUserId && ownerNicknames[l.ownerId] && (
                  <OwnerTag> ({ownerNicknames[l.ownerId]})</OwnerTag>
                )}
              </ListRow>
            ))}
          </ListRows>
          {error && (
            <Error>{t("common.errorPrefix", { message: error })}</Error>
          )}
          {!canMove && <Prompt>{t("item.moveOrCopyMoveDisabledHint")}</Prompt>}
          <ButtonRow>
            <Button
              visible
              btnType="ghost"
              clicked={onCancel}
              disabled={submitting}
            >
              {t("common.cancel")}
            </Button>
            <Button
              visible
              clicked={() => runAction("copy", onCopy)}
              disabled={!selectedListId || submitting}
            >
              {t("item.moveOrCopyCopyButton")}
            </Button>
            <Button
              visible
              clicked={() => runAction("move", onMove)}
              disabled={!selectedListId || submitting || !canMove}
            >
              {t("item.moveOrCopyMoveButton")}
            </Button>
          </ButtonRow>
        </>
      )}
    </Form>
  );
}

export default MoveOrCopyItemToListForm;
