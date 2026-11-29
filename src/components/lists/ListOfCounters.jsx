import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Input from "../ui/Input";
import IconButton from "../ui/IconButton";
import Spinner from "../ui/Spinner";
import { useToday } from "../../hooks/useToday";
import { getDayCount } from "../../utils/counterHistory";
import { buildCounterListText, compareNames } from "../../utils/counterText";
import { isDateKey, shiftDateKey } from "../../utils/dateKey";
import DeleteModal from "../modals/DeleteModal";
import ExportCounterTextModal from "../modals/ExportCounterTextModal";
import RenameCounterModal from "../modals/RenameCounterModal";
import ResetAllCountersModal from "../modals/ResetAllCountersModal";
import { DeleteIcon, EditIcon } from "../ui/icons";

const StyledListOfCounters = styled.div`
  background: ${(props) => props.theme.colors.surfaceSunken};
  text-align: left;
`;

const DayNav = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const DateInput = styled.input`
  flex: 1;
  min-width: 0;
  height: 44px;
  box-sizing: border-box;
  padding: 0 12px;
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.md};
  background: ${(props) => props.theme.colors.surface};
  color: ${(props) => props.theme.colors.text};
  font: inherit;
  text-align: center;
`;

const ReadOnlyNote = styled.div`
  padding: 8px 12px 0;
  color: ${(props) => props.theme.colors.textMuted};
  font-size: 0.8rem;
`;

const ReadOnlyCount = styled.span`
  flex-shrink: 0;
  min-width: 32px;
  text-align: right;
  font-family: ${(props) => props.theme.font.display};
  font-size: 1.3rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${(props) =>
    props.$zero ? props.theme.colors.textMuted : props.theme.colors.text};
`;

const AddForm = styled.form`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const InputWrapper = styled.div`
  flex: 1;
  min-width: 0;
`;

const ToolbarRow = styled.div`
  display: flex;
  justify-content: space-between;
  padding: 6px 12px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const EmptyMessage = styled.div`
  padding: 16px 12px;
  color: ${(props) => props.theme.colors.textMuted};
  font-size: 0.9rem;
`;

const CounterRow = styled.div`
  padding: 10px 12px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};

  /* A supplement with no doses yet (today: still to take; past day: not
     taken) gets a soft amber tint so it stands out from the ones done. */
  &[data-zero="true"] {
    background: ${(props) => props.theme.colors.clayTint};
  }
`;

const NameLine = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`;

const CounterName = styled.span`
  min-width: 0;
  overflow-wrap: break-word;
  word-break: break-word;
  font-size: 0.95rem;
  font-weight: 500;
  color: ${(props) => props.theme.colors.text};
`;

const NameActions = styled.div`
  display: flex;
  align-items: center;
  flex-shrink: 0;
`;

const ControlsLine = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 6px;
`;

const StepButton = styled.button`
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.md};
  background: ${(props) =>
    props.$primary ? props.theme.colors.ink : props.theme.colors.surface};
  color: ${(props) =>
    props.$primary ? props.theme.colors.surface : props.theme.colors.text};
  font: inherit;
  font-size: 1.5rem;
  line-height: 1;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${(props) =>
      props.$primary
        ? props.theme.colors.inkHover
        : props.theme.colors.surfaceSunken};
  }

  &:focus-visible {
    outline: 2px solid ${(props) => props.theme.colors.ink};
    outline-offset: 2px;
  }

  &:disabled {
    color: ${(props) => props.theme.colors.textMuted};
    cursor: not-allowed;
    opacity: 0.5;
  }
`;

const Count = styled.span`
  min-width: 56px;
  text-align: center;
  font-family: ${(props) => props.theme.font.display};
  font-size: 1.6rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${(props) => props.theme.colors.text};
`;

const ResetButton = styled.button`
  margin-left: auto;
  padding: 8px 10px;
  border: none;
  border-radius: ${(props) => props.theme.radius.sm};
  background: transparent;
  color: ${(props) => props.theme.colors.textMuted};
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${(props) => props.theme.colors.surface};
    color: ${(props) => props.theme.colors.text};
  }

  &:focus-visible {
    outline: 2px solid ${(props) => props.theme.colors.ink};
    outline-offset: 1px;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.4;
  }
`;

function ListOfCounters({
  items,
  listName,
  loading = false,
  onAdd,
  onIncrement,
  onDecrement,
  onReset,
  onDelete,
  onResetAll,
  onRename,
}) {
  const { t } = useTranslation();
  const today = useToday();
  // null means "follow today" (so the view rolls over at midnight by itself);
  // a date key means the person navigated to a specific past day.
  const [pickedDate, setPickedDate] = useState(null);
  const viewDate = pickedDate ?? today;
  const isToday = viewDate === today;
  const [text, setText] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [isConfirmingResetAll, setIsConfirmingResetAll] = useState(false);
  const [renamingId, setRenamingId] = useState(null);
  const [isExporting, setIsExporting] = useState(false);

  // Alphabetical by name (see compareNames). Display order only; nothing is
  // stored.
  const entries = items
    ? Object.entries(items).sort(([, a], [, b]) =>
        compareNames(a.listItemText, b.listItemText),
      )
    : [];

  // Never past today: "YYYY-MM-DD" keys compare correctly as strings.
  const goToDate = (dateKey) =>
    setPickedDate(dateKey >= today ? null : dateKey);

  // Only counters that actually hold a count today need writing; the button is
  // disabled when there are none, so a general reset is never a no-op write.
  const nonZeroIds = entries
    .filter(([, item]) => getDayCount(item, today) > 0)
    .map(([id]) => id);

  const confirmResetAll = async () => {
    // Ids are read at confirm time, not when the modal opened, so counts that
    // changed in between (e.g. from another device) are still reset.
    setIsConfirmingResetAll(false);
    await onResetAll(nonZeroIds, today);
  };

  const confirmRename = async (newName) => {
    const id = renamingId;
    setRenamingId(null);
    // Saving an unchanged name is a no-op, not a write.
    if (newName === items[id].listItemText) return;
    await onRename(id, newName);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const added = await onAdd(text);
    if (added) setText("");
  };

  const confirmDelete = async () => {
    const id = deletingId;
    setDeletingId(null);
    await onDelete(id);
  };

  const getRows = () => {
    if (loading) return <Spinner />;
    if (entries.length === 0) {
      return <EmptyMessage>{t("counter.empty")}</EmptyMessage>;
    }
    return entries.map(([id, item]) => {
      const name = item.listItemText;
      const count = getDayCount(item, today);
      return (
        <CounterRow key={id} data-zero={count === 0}>
          <NameLine>
            <CounterName>{name}</CounterName>
            <NameActions>
              <IconButton
                icon={EditIcon}
                altName={t("counter.edit", { name })}
                clicked={() => setRenamingId(id)}
              />
              <IconButton
                icon={DeleteIcon}
                altName={t("counter.delete", { name })}
                clicked={() => setDeletingId(id)}
              />
            </NameActions>
          </NameLine>
          <ControlsLine>
            <StepButton
              type="button"
              aria-label={t("counter.decrement", { name })}
              disabled={count <= 0}
              onClick={() => onDecrement(id, today)}
            >
              −
            </StepButton>
            <Count
              role="status"
              aria-label={t("counter.countLabel", { name, count })}
            >
              {count}
            </Count>
            <StepButton
              type="button"
              $primary
              aria-label={t("counter.increment", { name })}
              onClick={() => onIncrement(id, today)}
            >
              +
            </StepButton>
            <ResetButton
              type="button"
              aria-label={t("counter.resetLabel", { name })}
              disabled={count === 0}
              onClick={() => onReset(id, today)}
            >
              {t("counter.reset")}
            </ResetButton>
          </ControlsLine>
        </CounterRow>
      );
    });
  };

  // Export is about which supplements there are, not today's doses, so it is
  // offered on every day; the general reset only makes sense for today.
  const toolbar = !loading && entries.length > 0 && (
    <ToolbarRow>
      <Button visible btnType="ghost" clicked={() => setIsExporting(true)}>
        {t("counter.export")}
      </Button>
      {isToday && (
        <Button
          visible
          btnType="ghost"
          disabled={nonZeroIds.length === 0}
          clicked={() => setIsConfirmingResetAll(true)}
        >
          {t("counter.resetAll")}
        </Button>
      )}
    </ToolbarRow>
  );

  // A past day: the same supplements with that day's doses, nothing editable.
  const getReadOnlyRows = () => {
    if (loading) return <Spinner />;
    const hadDoses = entries.some(
      ([, item]) => getDayCount(item, viewDate) > 0,
    );
    if (!hadDoses) {
      return <EmptyMessage>{t("counter.noDosesThatDay")}</EmptyMessage>;
    }
    return entries.map(([id, item]) => {
      const count = getDayCount(item, viewDate);
      return (
        <CounterRow key={id} data-zero={count === 0}>
          <NameLine>
            <CounterName>{item.listItemText}</CounterName>
            <ReadOnlyCount $zero={count === 0}>{count}</ReadOnlyCount>
          </NameLine>
        </CounterRow>
      );
    });
  };

  return (
    <StyledListOfCounters>
      <DeleteModal
        visible={deletingId !== null}
        confirm={confirmDelete}
        cancel={() => setDeletingId(null)}
        listItemDeleting={deletingId !== null ? items?.[deletingId] : undefined}
      />
      <ResetAllCountersModal
        visible={isConfirmingResetAll}
        confirm={confirmResetAll}
        cancel={() => setIsConfirmingResetAll(false)}
      />
      {renamingId !== null && items?.[renamingId] && (
        <RenameCounterModal
          itemId={renamingId}
          items={items}
          save={confirmRename}
          cancel={() => setRenamingId(null)}
        />
      )}
      {isExporting && (
        <ExportCounterTextModal
          listName={listName}
          text={buildCounterListText(items)}
          close={() => setIsExporting(false)}
        />
      )}
      <DayNav>
        <StepButton
          type="button"
          aria-label={t("counter.prevDay")}
          onClick={() => goToDate(shiftDateKey(viewDate, -1))}
        >
          ‹
        </StepButton>
        <DateInput
          type="date"
          aria-label={t("counter.dateLabel")}
          value={viewDate}
          max={today}
          onChange={(e) => {
            if (isDateKey(e.target.value)) goToDate(e.target.value);
          }}
        />
        <StepButton
          type="button"
          aria-label={t("counter.nextDay")}
          disabled={isToday}
          onClick={() => goToDate(shiftDateKey(viewDate, 1))}
        >
          ›
        </StepButton>
        {!isToday && (
          <Button visible btnType="ghost" clicked={() => setPickedDate(null)}>
            {t("counter.today")}
          </Button>
        )}
      </DayNav>
      {!isToday ? (
        <>
          <ReadOnlyNote>{t("counter.readOnlyNote")}</ReadOnlyNote>
          {toolbar}
          {getReadOnlyRows()}
        </>
      ) : (
        <>
          <AddForm onSubmit={handleSubmit}>
            <InputWrapper>
              <Input
                placeholder={t("counter.addPlaceholder")}
                value={text}
                inputChanged={(e) => setText(e.target.value)}
              />
            </InputWrapper>
            <Button visible type="submit">
              {t("counter.add")}
            </Button>
          </AddForm>
          {toolbar}
          {getRows()}
        </>
      )}
    </StyledListOfCounters>
  );
}

export default ListOfCounters;
