import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import IconButton from "../ui/IconButton";
import Checkbox from "../ui/Checkbox";
import { DeleteIcon } from "../ui/icons";
import DeleteModal from "./DeleteModal";
import formatRelativeTime from "../../utils/formatRelativeTime";
import notesDisabledScope from "../../utils/notesDisabledScope";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 16px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const NoteList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 16px;
`;

const EmptyMessage = styled.p`
  color: ${(props) => props.theme.colors.textMuted};
  font-size: 0.9rem;
  margin: 0 0 16px;
`;

const NoteRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 0;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const NoteBody = styled.div`
  min-width: 0;
`;

const NoteText = styled.p`
  margin: 0 0 4px;
  color: ${(props) => props.theme.colors.text};
  font-size: 0.92rem;
  overflow-wrap: break-word;
`;

const NoteMeta = styled.p`
  margin: 0;
  color: ${(props) => props.theme.colors.textMuted};
  font-size: 0.78rem;
`;

const NoteTextarea = styled.textarea`
  width: 100%;
  box-sizing: border-box;
  min-height: 70px;
  outline: none;
  resize: vertical;
  font: inherit;
  font-size: 1rem;
  color: ${(props) => props.theme.colors.text};
  background: ${(props) => props.theme.colors.bg};
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.sm};
  padding: 8px 10px;
  margin-bottom: 10px;

  &:focus {
    border-color: ${(props) => props.theme.colors.ink};
  }
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
`;

const ButtonGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`;

const ErrorText = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0 0 10px;
`;

const DisabledBanner = styled.p`
  font-size: 0.88rem;
  color: ${(props) => props.theme.colors.textMuted};
  background: ${(props) => props.theme.colors.surfaceSunken};
  border-radius: ${(props) => props.theme.radius.sm};
  padding: 10px 12px;
  margin: 0 0 12px;
`;

const OwnerCheckboxRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.85rem;
  color: ${(props) => props.theme.colors.textMuted};
  margin-bottom: 12px;
`;

function noteTimestampMs(createdAt) {
  if (createdAt && typeof createdAt.toMillis === "function") {
    return createdAt.toMillis();
  }
  return createdAt ?? Date.now();
}

function NotesModal({
  itemText,
  notes,
  loadingNotes,
  currentUserId,
  isListOwner,
  listNotesEnabled,
  itemNotesEnabled,
  onAddNote,
  onDeleteNote,
  onMarkUnread,
  onSetItemNotesEnabled,
  onClose,
}) {
  const { t, i18n } = useTranslation();
  const [text, setText] = useState("");
  const [deletingNoteId, setDeletingNoteId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);

  const disabledScope = notesDisabledScope(listNotesEnabled, itemNotesEnabled);

  const entries = notes
    ? Object.entries(notes).sort(
        (a, b) =>
          noteTimestampMs(a[1].createdAt) - noteTimestampMs(b[1].createdAt),
      )
    : [];

  const handleSubmit = async () => {
    if (!text.trim()) return;
    setLocalError(null);
    setSubmitting(true);
    try {
      await onAddNote(text.trim());
      setText("");
      onClose();
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      onClose={onClose}
      footer={
        <ButtonRow>
          {!disabledScope && (
            <Button visible clicked={handleSubmit} disabled={submitting}>
              {t("notes.submit")}
            </Button>
          )}
          <ButtonGroup>
            <Button visible btnType="ghost" clicked={onMarkUnread}>
              {t("notes.markUnread")}
            </Button>
            <Button visible btnType="ghost" clicked={onClose}>
              {t("common.close")}
            </Button>
          </ButtonGroup>
        </ButtonRow>
      }
    >
      <Title>{t("notes.title", { itemText })}</Title>

      {!loadingNotes && entries.length === 0 && (
        <EmptyMessage>{t("notes.empty")}</EmptyMessage>
      )}

      {entries.length > 0 && (
        <NoteList>
          {entries.map(([id, note]) => {
            const canDelete = note.createdBy === currentUserId || isListOwner;
            return (
              <NoteRow key={id}>
                <NoteBody>
                  <NoteText>{note.noteText}</NoteText>
                  <NoteMeta>
                    {note.createdByNickname ??
                      note.createdByEmail?.split("@")[0] ??
                      note.createdBy}
                    {" – "}
                    {formatRelativeTime(
                      noteTimestampMs(note.createdAt),
                      i18n.language,
                    )}
                  </NoteMeta>
                </NoteBody>
                {canDelete && (
                  <IconButton
                    icon={DeleteIcon}
                    altName={t("notes.delete")}
                    clicked={() => setDeletingNoteId(id)}
                  />
                )}
              </NoteRow>
            );
          })}
        </NoteList>
      )}

      {disabledScope ? (
        <DisabledBanner>
          {t(
            disabledScope === "list"
              ? "notes.disabledByList"
              : "notes.disabledByItem",
          )}
        </DisabledBanner>
      ) : (
        <NoteTextarea
          placeholder={t("notes.placeholder")}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      )}

      {isListOwner && listNotesEnabled !== false && (
        <OwnerCheckboxRow>
          <Checkbox
            checked={itemNotesEnabled !== false}
            onChange={() => onSetItemNotesEnabled(itemNotesEnabled === false)}
            label={t("notes.allowForItem")}
          />
          {t("notes.allowForItem")}
        </OwnerCheckboxRow>
      )}

      {localError && <ErrorText>{localError}</ErrorText>}

      <DeleteModal
        visible={!!deletingNoteId}
        caption={notes?.[deletingNoteId]?.noteText}
        confirm={async () => {
          try {
            await onDeleteNote(deletingNoteId);
          } catch (err) {
            setLocalError(err.message);
          } finally {
            setDeletingNoteId(null);
          }
        }}
        cancel={() => setDeletingNoteId(null)}
      />
    </Modal>
  );
}

export default NotesModal;
