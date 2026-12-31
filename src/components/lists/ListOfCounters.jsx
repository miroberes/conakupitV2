import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Input from "../ui/Input";
import IconButton from "../ui/IconButton";
import Spinner from "../ui/Spinner";
import { useDelayedFlag } from "../../hooks/useDelayedFlag";
import { useToday } from "../../hooks/useToday";
import CounterCategoryPicker from "./CounterCategoryPicker";
import groupListItemsByCategory from "./groupListItemsByCategory";
import { getDayCount } from "../../utils/counterHistory";
import { getMissedStreak, isMissedFlagged } from "../../utils/missedStreak";
import { buildCounterListText, compareNames } from "../../utils/counterText";
import { isDateKey, shiftDateKey } from "../../utils/dateKey";
import DeleteModal from "../modals/DeleteModal";
import ExportCounterTextModal from "../modals/ExportCounterTextModal";
import EditCounterModal from "../modals/EditCounterModal";
import ResetAllCountersModal from "../modals/ResetAllCountersModal";
import { DeleteIcon, EditIcon } from "../ui/icons";

const StyledListOfCounters = styled.div`
  background: ${(props) => props.theme.colors.surfaceSunken};
  text-align: left;
`;

const SyncNotice = styled.div`
  padding: 8px 12px;
  background: ${(props) => props.theme.colors.clayTint};
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
  color: ${(props) => props.theme.colors.text};
  font-size: 0.85rem;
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

const AddRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`;

const CategoryHeader = styled.div`
  padding: 6px 12px;
  background: ${(props) => props.theme.colors.surface};
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
  color: ${(props) => props.theme.colors.textMuted};
  font-size: 0.8rem;
  font-weight: 700;
`;

const AddForm = styled.form`
  display: flex;
  flex-direction: column;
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

// Solid surface + red border rather than a red tint: the flag always sits on a
// row with no doses today (amber tint), and this keeps the text well above the
// 4.5:1 contrast minimum there.
const MissedFlag = styled.div`
  display: inline-block;
  margin-top: 6px;
  padding: 2px 8px;
  border: 1px solid ${(props) => props.theme.colors.danger};
  border-radius: ${(props) => props.theme.radius.sm};
  background: ${(props) => props.theme.colors.surface};
  color: ${(props) => props.theme.colors.danger};
  font-size: 0.8rem;
  font-weight: 700;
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

// A write normally waits a fraction of a second for the server to acknowledge
// it, so a notice is only worth showing once that has clearly dragged on.
const SYNC_NOTICE_DELAY_MS = 4000;
const SYNCED = { hasPendingWrites: false, fromCache: false };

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
  onEdit,
  categories = [],
  categoryNames = [],
  sync = SYNCED,
}) {
  const { t } = useTranslation();
  const today = useToday();
  // null means "follow today" (so the view rolls over at midnight by itself);
  // a date key means the person navigated to a specific past day.
  const [pickedDate, setPickedDate] = useState(null);
  // Taps are saved on this device instantly but only reach the server when the
  // connection works; say so when that lingers, because the other devices
  // cannot see them until it does.
  const isUnsynced = useDelayedFlag(
    sync.hasPendingWrites,
    SYNC_NOTICE_DELAY_MS,
  );
  const isStale = useDelayedFlag(
    sync.fromCache && !sync.hasPendingWrites,
    SYNC_NOTICE_DELAY_MS,
  );
  const viewDate = pickedDate ?? today;
  const isToday = viewDate === today;
  const yesterday = shiftDateKey(today, -1);
  const isYesterday = viewDate === yesterday;
  const [text, setText] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [isConfirmingResetAll, setIsConfirmingResetAll] = useState(false);
  const [editingId, setEditingId] = useState(null);
  // Sticky on purpose: adding several supplements to one category in a row
  // should not mean re-picking it every time.
  const [addCategory, setAddCategory] = useState("");
  const [isExporting, setIsExporting] = useState(false);

  // Alphabetical by name (see compareNames). Display order only; nothing is
  // stored.
  const entries = items
    ? Object.entries(items).sort(([, a], [, b]) =>
        compareNames(a.listItemText, b.listItemText),
      )
    : [];

  // Grouped by category exactly like the shopping list (same function). The
  // headers only appear once at least one supplement actually has a category,
  // so a list that does not use categories looks as it always did.
  const groups = items
    ? groupListItemsByCategory(items, categories, t("catalog.uncategorized"))
    : [];
  const showCategoryHeaders = groups.some(
    (group) => group.categoryId !== undefined,
  );
  const renderGroups = (renderRow) =>
    groups.map(({ categoryName, entries: groupEntries }) => (
      <div key={categoryName}>
        {showCategoryHeaders && (
          <CategoryHeader>
            {`${categoryName} (${groupEntries.length})`}
          </CategoryHeader>
        )}
        {groupEntries.map(({ id, item }) => renderRow(id, item))}
      </div>
    ));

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

  const confirmEdit = async ({ name, categoryName }) => {
    const id = editingId;
    setEditingId(null);
    const item = items[id];
    const sameCategory = (a, b) =>
      a.trim().toLowerCase() === b.trim().toLowerCase();
    const currentCategoryName =
      categories.find((c) => c.id === item.categoryId)?.name ?? "";
    // Only what actually changed is sent; saving with no change is a no-op,
    // not a write.
    const changes = {};
    if (name !== item.listItemText) changes.name = name;
    if (!sameCategory(categoryName, currentCategoryName)) {
      changes.categoryName = categoryName;
    }
    if (Object.keys(changes).length === 0) return;
    await onEdit(id, changes);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const added = await onAdd(text, addCategory);
    if (added) setText("");
  };

  const confirmDelete = async () => {
    const id = deletingId;
    setDeletingId(null);
    await onDelete(id);
  };

  // One supplement row with its dose controls, writing to `dateKey`. Today gets
  // the full set (rename, delete, missed flag); yesterday only the doses, since
  // the rest is about the list itself or the present.
  const renderDoseRows = (dateKey, { isFullEdit }) =>
    renderGroups((id, item) => {
      const name = item.listItemText;
      const count = getDayCount(item, dateKey);
      const missedDays = isFullEdit ? getMissedStreak(item, today) : 0;
      return (
        <CounterRow key={id} data-zero={count === 0}>
          <NameLine>
            <CounterName>{name}</CounterName>
            {isFullEdit && (
              <NameActions>
                <IconButton
                  icon={EditIcon}
                  altName={t("counter.edit", { name })}
                  clicked={() => setEditingId(id)}
                />
                <IconButton
                  icon={DeleteIcon}
                  altName={t("counter.delete", { name })}
                  clicked={() => setDeletingId(id)}
                />
              </NameActions>
            )}
          </NameLine>
          {isMissedFlagged(missedDays) && (
            <MissedFlag>
              <span aria-hidden="true">⚠</span>{" "}
              {t("counter.missedDays", { count: missedDays })}
            </MissedFlag>
          )}
          <ControlsLine>
            <StepButton
              type="button"
              aria-label={t("counter.decrement", { name })}
              disabled={count <= 0}
              onClick={() => onDecrement(id, dateKey)}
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
              onClick={() => onIncrement(id, dateKey)}
            >
              +
            </StepButton>
            <ResetButton
              type="button"
              aria-label={t("counter.resetLabel", { name })}
              disabled={count === 0}
              onClick={() => onReset(id, dateKey)}
            >
              {t("counter.reset")}
            </ResetButton>
          </ControlsLine>
        </CounterRow>
      );
    });

  const getRows = () => {
    if (loading) return <Spinner />;
    if (entries.length === 0) {
      return <EmptyMessage>{t("counter.empty")}</EmptyMessage>;
    }
    return renderDoseRows(today, { isFullEdit: true });
  };

  // Yesterday can still be corrected, or filled in if nothing was logged. Unlike
  // an older day it always lists every supplement, even when all are at 0:
  // that is exactly when there is something to reconstruct.
  const getYesterdayRows = () => {
    if (loading) return <Spinner />;
    if (entries.length === 0) {
      return <EmptyMessage>{t("counter.empty")}</EmptyMessage>;
    }
    const nothingLogged = entries.every(
      ([, item]) => getDayCount(item, yesterday) === 0,
    );
    return (
      <>
        {nothingLogged && (
          <ReadOnlyNote>{t("counter.nothingLoggedYesterday")}</ReadOnlyNote>
        )}
        {renderDoseRows(yesterday, { isFullEdit: false })}
      </>
    );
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

  // A day before yesterday: the same supplements with that day's doses, nothing
  // editable.
  const getReadOnlyRows = () => {
    if (loading) return <Spinner />;
    const hadDoses = entries.some(
      ([, item]) => getDayCount(item, viewDate) > 0,
    );
    if (!hadDoses) {
      return <EmptyMessage>{t("counter.noDosesThatDay")}</EmptyMessage>;
    }
    return renderGroups((id, item) => {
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
      {editingId !== null && items?.[editingId] && (
        <EditCounterModal
          itemId={editingId}
          items={items}
          categories={categories}
          categoryNames={categoryNames}
          save={confirmEdit}
          cancel={() => setEditingId(null)}
        />
      )}
      {isExporting && (
        <ExportCounterTextModal
          listName={listName}
          text={buildCounterListText(items)}
          close={() => setIsExporting(false)}
        />
      )}
      {(isUnsynced || isStale) && (
        <SyncNotice aria-live="polite">
          {isUnsynced ? t("counter.syncPending") : t("counter.syncOffline")}
        </SyncNotice>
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
      {isToday ? (
        <>
          <AddForm onSubmit={handleSubmit}>
            <AddRow>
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
            </AddRow>
            <CounterCategoryPicker
              names={categoryNames}
              value={addCategory}
              onChange={setAddCategory}
            />
          </AddForm>
          {toolbar}
          {getRows()}
        </>
      ) : isYesterday ? (
        <>
          <ReadOnlyNote>{t("counter.editYesterdayNote")}</ReadOnlyNote>
          {toolbar}
          {getYesterdayRows()}
        </>
      ) : (
        <>
          <ReadOnlyNote>{t("counter.readOnlyNote")}</ReadOnlyNote>
          {toolbar}
          {getReadOnlyRows()}
        </>
      )}
    </StyledListOfCounters>
  );
}

export default ListOfCounters;
