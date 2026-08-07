import React from "react";
import { Trans, useTranslation } from "react-i18next";
import styled from "styled-components";
import Button from "../ui/Button";
import Modal from "../ui/Modal";

const Title = styled.h3`
  margin: 0 0 8px;
  font-family: ${(props) => props.theme.font.display};
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const Prompt = styled.p`
  margin: 0;
  color: ${(props) => props.theme.colors.text};
  font-size: 0.9rem;
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
`;

function SaveItemToCatalogModal({ visible, itemText, onSave, onSkip }) {
  const { t } = useTranslation();
  if (!visible) return null;

  return (
    <Modal onClose={onSkip}>
      <Title>{t("catalog.saveModalTitle")}</Title>
      <Prompt>
        <Trans i18nKey="catalog.saveModalPrompt" values={{ itemText }}>
          Uložiť položku <strong>{{ itemText }}</strong> aj do katalógu?
        </Trans>
      </Prompt>
      <ButtonRow>
        <Button visible btnType="ghost" clicked={onSkip}>
          {t("catalog.skip")}
        </Button>
        <Button visible clicked={onSave}>
          {t("catalog.save")}
        </Button>
      </ButtonRow>
    </Modal>
  );
}

export default SaveItemToCatalogModal;
