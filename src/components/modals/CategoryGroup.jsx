import React, { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { ChevronIcon, EditIcon } from "../ui/icons";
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

const Body = styled.div`
  padding-bottom: 6px;
`;

const RenameForm = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 4px;
`;

const RenameButtonRow = styled.div`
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
  canRenameCategory,
  onRenameCategory,
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(category);
  const [renameError, setRenameError] = useState(null);

  const startRename = () => {
    setRenameValue(category);
    setRenameError(null);
    setRenaming(true);
  };

  const cancelRename = () => {
    setRenaming(false);
    setRenameError(null);
  };

  const saveRename = async () => {
    const trimmed = renameValue.trim();
    if (trimmed.length < 3) {
      setRenameError(t("catalog.categoryTooShort"));
      return;
    }
    if (trimmed === category) {
      cancelRename();
      return;
    }
    const success = await onRenameCategory(category, trimmed);
    if (success) cancelRename();
  };

  return (
    <Section>
      {renaming ? (
        <RenameForm>
          <Input
            value={renameValue}
            inputChanged={(e) => setRenameValue(e.target.value)}
          />
          {renameError && <ErrorText>{renameError}</ErrorText>}
          <RenameButtonRow>
            <Button visible btnType="ghost" clicked={cancelRename}>
              {t("common.cancel")}
            </Button>
            <Button visible clicked={saveRename}>
              {t("catalog.save")}
            </Button>
          </RenameButtonRow>
        </RenameForm>
      ) : (
        <Row>
          <ToggleButton
            type="button"
            $open={open}
            onClick={() => setOpen((prev) => !prev)}
            aria-expanded={open}
          >
            <HeadingText>{category}</HeadingText>
            <ChevronIcon />
          </ToggleButton>
          {canRenameCategory && (
            <IconButton
              icon={EditIcon}
              altName={t("catalog.renameCategory")}
              clicked={startRename}
            />
          )}
        </Row>
      )}
      {open && <Body>{children}</Body>}
    </Section>
  );
}

export default CategoryGroup;
