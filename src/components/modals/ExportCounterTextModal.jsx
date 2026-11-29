import { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import { downloadTextFile } from "../../utils/downloadTextFile";
import { slugify } from "../../utils/slug";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 12px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const TextArea = styled.textarea`
  display: block;
  width: 100%;
  box-sizing: border-box;
  padding: 10px 12px;
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.md};
  background: ${(props) => props.theme.colors.surfaceSunken};
  color: ${(props) => props.theme.colors.text};
  font: inherit;
  line-height: 1.5;
  resize: vertical;
`;

const Hint = styled.p`
  margin: 8px 0 0;
  font-size: 0.85rem;
  color: ${(props) => props.theme.colors.textMuted};
`;

const ButtonRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
`;

const MIN_ROWS = 3;
const MAX_ROWS = 12;

function ExportCounterTextModal({ listName, text, close }) {
  const { t } = useTranslation();
  const textAreaRef = useRef(null);
  const [copyState, setCopyState] = useState("idle"); // idle | copied | failed

  useEffect(() => {
    if (copyState !== "copied") return undefined;
    const timer = setTimeout(() => setCopyState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [copyState]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyState("copied");
    } catch {
      // No clipboard access (insecure context, denied permission, old
      // browser): select the text so a manual copy is one keystroke away.
      textAreaRef.current?.select();
      setCopyState("failed");
    }
  };

  const handleDownload = () => {
    // text files conventionally end with a newline
    downloadTextFile(`${slugify(listName)}.txt`, `${text}\n`);
  };

  const rows = Math.min(
    MAX_ROWS,
    Math.max(MIN_ROWS, text.split("\n").length + 1),
  );

  return (
    <Modal
      onClose={close}
      footer={
        <ButtonRow>
          <Button visible btnType="ghost" clicked={close}>
            {t("common.close")}
          </Button>
          <Button visible btnType="ghost" clicked={handleDownload}>
            {t("exportModal.download")}
          </Button>
          <Button visible clicked={handleCopy}>
            {copyState === "copied"
              ? t("exportModal.copied")
              : t("exportModal.copy")}
          </Button>
        </ButtonRow>
      }
    >
      <Title>{t("exportModal.title")}</Title>
      <TextArea
        ref={textAreaRef}
        readOnly
        rows={rows}
        value={text}
        aria-label={t("exportModal.textLabel")}
      />
      {copyState === "failed" && <Hint>{t("exportModal.copyFailed")}</Hint>}
    </Modal>
  );
}

export default ExportCounterTextModal;
