import React from "react";
import { Trans, useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";

function SaveItemToCatalogModal({ visible, itemText, onSave, onSkip }) {
  const { t } = useTranslation();
  if (!visible) return null;

  return (
    <Modal onClose={onSkip}>
      <h3>{t("catalog.saveModalTitle")}</h3>
      <p>
        <Trans i18nKey="catalog.saveModalPrompt" values={{ itemText }}>
          Uložiť <strong>{{ itemText }}</strong> do katalógu?
        </Trans>
      </p>
      <div>
        <Button visible btnType="ghost" clicked={onSkip}>
          {t("catalog.skip")}
        </Button>
        <Button visible clicked={onSave}>
          {t("catalog.save")}
        </Button>
      </div>
    </Modal>
  );
}

export default SaveItemToCatalogModal;
