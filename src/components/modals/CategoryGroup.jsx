import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import {
  AddIcon,
  ChevronIcon,
  DeleteIcon,
  EditIcon,
  LockIcon,
} from "../ui/icons";
import IconButton from "../ui/IconButton";
import Input from "../ui/Input";
import Button from "../ui/Button";

const Section = styled.div`
  border-bottom: 1px solid ${(props) => props.theme.colors.border};

  &:last-child {
    border-bottom: none;
  }
`;

const Row = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
`;

const ToggleButton = styled.button`
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1;
  min-width: 0;
  background: none;
  border: none;
  padding: 10px 4px;
  cursor: pointer;
  font: inherit;
  text-align: left;

  svg {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }
`;

const HeadingText = styled.span`
  font-size: 0.88rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Actions = styled.div`
  display: flex;
  gap: 4px;
  flex-shrink: 0;
`;

const LockedNotice = styled.span`
  display: flex;
  align-items: center;
  padding: 0 12px;
  color: ${(props) => props.theme.colors.textMuted};

  svg {
    width: 18px;
    height: 18px;
  }
`;

const Body = styled.div`
  padding-bottom: 6px;
`;

const InlineForm = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 4px;
`;

const InlineButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

const ErrorText = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0;
`;

function CategoryGroup({
  category,
  children,
  itemCount,
  canManage,
  locked = true,
  open,
  onToggle,
  onRename,
  onRequestDelete,
  onAddItem,
  itemEditingActive,
  onStartEditing,
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState(null); // null | "rename" | "add"
  const [fieldValue, setFieldValue] = useState("");
  const [error, setError] = useState(null);

  // An item (in this category or another) started its own edit/move form -
  // close ours so the two never show at once.
  const [lastItemEditingActive, setLastItemEditingActive] =
    useState(itemEditingActive);
  if (itemEditingActive !== lastItemEditingActive) {
    setLastItemEditingActive(itemEditingActive);
    if (itemEditingActive) {
      setMode(null);
      setError(null);
    }
  }

  const startRename = () => {
    setFieldValue(category.name);
    setError(null);
    setMode("rename");
    onStartEditing?.();
  };

  const startAdd = () => {
    setFieldValue("");
    setError(null);
    setMode("add");
    onStartEditing?.();
  };

  const cancel = () => {
    setMode(null);
    setError(null);
  };

  const saveRename = async () => {
    const trimmed = fieldValue.trim();
    if (trimmed.length < 3) {
      setError(t("catalog.categoryTooShort"));
      return;
    }
    if (trimmed === category.name) {
      cancel();
      return;
    }
    const success = await onRename(trimmed);
    if (success) cancel();
  };

  const saveNewItem = async () => {
    const trimmed = fieldValue.trim();
    if (!trimmed) {
      setError(t("item.textRequired"));
      return;
    }
    const success = await onAddItem(trimmed);
    if (success) cancel();
  };

  return (
    <Section>
      {mode === "rename" ? (
        <InlineForm>
          <Input
            value={fieldValue}
            inputChanged={(e) => setFieldValue(e.target.value)}
          />
          {error && <ErrorText>{error}</ErrorText>}
          <InlineButtonRow>
            <Button visible btnType="ghost" clicked={cancel}>
              {t("common.cancel")}
            </Button>
            <Button visible clicked={saveRename}>
              {t("catalog.save")}
            </Button>
          </InlineButtonRow>
        </InlineForm>
      ) : (
        <Row>
          <ToggleButton
            type="button"
            $open={open}
            onClick={onToggle}
            aria-expanded={open}
          >
            <HeadingText>
              {itemCount === undefined
                ? category.name
                : `${category.name} (${itemCount})`}
            </HeadingText>
            <ChevronIcon />
          </ToggleButton>
          {canManage ? (
            <Actions>
              <IconButton
                icon={AddIcon}
                altName={t("catalog.addItemToCategory")}
                clicked={startAdd}
              />
              <IconButton
                icon={EditIcon}
                altName={t("catalog.renameCategory")}
                clicked={startRename}
              />
              <IconButton
                icon={DeleteIcon}
                altName={t("catalog.deleteCategory")}
                clicked={onRequestDelete}
              />
            </Actions>
          ) : (
            locked && (
              <LockedNotice
                role="img"
                aria-label={t("catalog.locked")}
                title={t("catalog.locked")}
              >
                <LockIcon />
              </LockedNotice>
            )
          )}
        </Row>
      )}
      {mode === "add" && (
        <InlineForm>
          <Input
            value={fieldValue}
            inputChanged={(e) => setFieldValue(e.target.value)}
          />
          {error && <ErrorText>{error}</ErrorText>}
          <InlineButtonRow>
            <Button visible btnType="ghost" clicked={cancel}>
              {t("common.cancel")}
            </Button>
            <Button visible clicked={saveNewItem}>
              {t("catalog.save")}
            </Button>
          </InlineButtonRow>
        </InlineForm>
      )}
      {open && <Body>{children}</Body>}
    </Section>
  );
}

export default CategoryGroup;
