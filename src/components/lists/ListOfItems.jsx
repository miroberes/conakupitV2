import { useState } from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Spinner from "../ui/Spinner";
import ListRow from "./ListRow";
import InitialEmptyList from "./InitialEmptyList";
import DeleteModal from "../modals/DeleteModal";
import IconButton from "../ui/IconButton";
import AddRowTrigger from "../ui/AddRowTrigger";
import {
  AddIcon,
  CatalogIcon,
  ChevronIcon,
  CollapseAllIcon,
  DeleteIcon,
} from "../ui/icons";
import groupListItemsByCategory from "./groupListItemsByCategory";
import filterItemGroups from "./filterItemGroups";
import hasUnreadNotes from "../../utils/hasUnreadNotes";
import notesDisabledScope from "../../utils/notesDisabledScope";

const StyledListOfItems = styled.div`
  background: ${(props) => props.theme.colors.surfaceSunken};
  text-align: left;
`;

const TriggerRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 12px 10px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const EmptyMessage = styled.div`
  padding: 16px 12px;
  color: ${(props) => props.theme.colors.textMuted};
  font-size: 0.9rem;
`;

const CategoryToggleButton = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  background: none;
  border: none;
  padding: 10px 12px 4px;
  cursor: pointer;
  font: inherit;
  text-align: left;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};

  svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }
`;

const CategoryHeaderRow = styled.div`
  display: flex;
  align-items: center;
`;

const SectionBanner = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  width: 100%;
  margin-top: 4px;
  padding: 4px 4px 4px 12px;
  background: ${(props) => props.theme.colors[`${props.$accent}Tint`]};
  border-top: 1px solid ${(props) => props.theme.colors[props.$accent]};
`;

const SectionToggleButton = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
  background: none;
  border: none;
  padding: 6px 0;
  cursor: pointer;
  font: inherit;
  text-align: left;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors[props.$accent]};

  svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }
`;

function ListOfItems({
  loadingListItems,
  currentListName,
  listItems,
  categories = [],
  currentUserId,
  isListOwner,
  isSharedList = false,
  listNotesEnabled,
  clicked,
  markdone,
  onDelete,
  isDeleteModalVisible,
  listItemDeletingKey,
  confirmDelete,
  cancelDelete,
  isCreateListItemButtonHidden,
  onCreateButtonClick,
  isListModalVisible,
  onOpenCatalogPicker,
  onAddItemToCategory,
  onOpenNotes,
  onClearDone,
  isClearDoneModalVisible,
  clearDoneCount,
  clearDoneUncataloguedNames = [],
  confirmClearDone,
  cancelClearDone,
  searchQuery = "",
}) {
  const { t } = useTranslation();
  const isSearching = searchQuery.trim().length > 0;
  const [closedCategories, setClosedCategories] = useState(() => new Set());
  const [openSections, setOpenSections] = useState({
    active: true,
    done: true,
  });

  const toggleSection = (sectionKey) =>
    setOpenSections((prev) => ({ ...prev, [sectionKey]: !prev[sectionKey] }));

  const toggleAllInSection = (sectionKey, categoryNames) =>
    setClosedCategories((prev) => {
      const keys = categoryNames.map((name) => `${sectionKey}:${name}`);
      const allClosed = keys.every((key) => prev.has(key));
      const next = new Set(prev);
      keys.forEach((key) => (allClosed ? next.delete(key) : next.add(key)));
      return next;
    });

  const toggleCategory = (key) =>
    setClosedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const triggerRow = !isCreateListItemButtonHidden && (
    <TriggerRow>
      <AddRowTrigger onClick={onCreateButtonClick}>
        {t("item.addNew")}
      </AddRowTrigger>
      <IconButton
        icon={CatalogIcon}
        altName={t("item.pickFromCatalog")}
        clicked={onOpenCatalogPicker}
      />
    </TriggerRow>
  );

  const getContent = () => {
    if (loadingListItems) return <Spinner />;
    if (currentListName && !isListModalVisible) return getContentComponents();
    return null;
  };

  const getContentComponents = () => {
    if (listItems && Object.keys(listItems).length !== 0) {
      const [activeItems, doneItems] = Object.entries(listItems).reduce(
        ([active, done], [id, item]) => {
          (item.listItemDone ? done : active)[id] = item;
          return [active, done];
        },
        [{}, {}],
      );
      const deletableDoneIds = Object.entries(doneItems)
        .filter(([, item]) => isListOwner || item.createdBy === currentUserId)
        .map(([id]) => id);
      const uncategorizedLabel = t("catalog.uncategorized");
      const rawActiveGroups = groupListItemsByCategory(
        activeItems,
        categories,
        uncategorizedLabel,
      );
      const rawDoneGroups = groupListItemsByCategory(
        doneItems,
        categories,
        uncategorizedLabel,
      );
      const activeGroups = isSearching
        ? filterItemGroups(rawActiveGroups, searchQuery)
        : rawActiveGroups;
      const doneGroups = isSearching
        ? filterItemGroups(rawDoneGroups, searchQuery)
        : rawDoneGroups;
      const activeItemCount = isSearching
        ? activeGroups.reduce((sum, g) => sum + g.entries.length, 0)
        : Object.keys(activeItems).length;
      const doneItemCount = isSearching
        ? doneGroups.reduce((sum, g) => sum + g.entries.length, 0)
        : Object.keys(doneItems).length;

      const renderGroups = (groups, sectionKey) =>
        groups.map(({ categoryName, categoryId, entries }) => {
          const key = `${sectionKey}:${categoryName}`;
          const isOpen = isSearching || !closedCategories.has(key);
          return (
            <div key={categoryName}>
              <CategoryHeaderRow>
                <CategoryToggleButton
                  type="button"
                  $open={isOpen}
                  onClick={() => !isSearching && toggleCategory(key)}
                  aria-expanded={isOpen}
                >
                  <ChevronIcon />
                  {`${categoryName} (${entries.length})`}
                </CategoryToggleButton>
                {sectionKey === "active" && (
                  <IconButton
                    icon={AddIcon}
                    altName={t("item.addToCategory", {
                      category: categoryName,
                    })}
                    clicked={() =>
                      onAddItemToCategory(categoryId, categoryName)
                    }
                  />
                )}
              </CategoryHeaderRow>
              {isOpen &&
                entries.map(({ id, item }) => {
                  const canEditOrDelete =
                    isListOwner || item.createdBy === currentUserId;
                  const itemHasUnreadNotes = hasUnreadNotes(
                    item,
                    currentUserId,
                  );
                  const scope = notesDisabledScope(
                    listNotesEnabled,
                    item.notesEnabled,
                  );
                  const discussionTooltip =
                    scope === "list"
                      ? t("item.discussionDisabledByList")
                      : scope === "item"
                        ? t("item.discussionDisabledByItem")
                        : undefined;
                  return (
                    <ListRow
                      key={id}
                      itemKey={id}
                      clicked={() => clicked(id)}
                      content={item.listItemText}
                      done={item.listItemDone}
                      onDelete={onDelete}
                      markdone={markdone}
                      canEditOrDelete={canEditOrDelete}
                      doneBy={item.doneBy}
                      undoneBy={item.undoneBy}
                      isSharedList={isSharedList}
                      hasUnreadNotes={itemHasUnreadNotes}
                      notesDisabled={!!scope}
                      discussionTooltip={discussionTooltip}
                      onOpenNotes={() => onOpenNotes(id)}
                    />
                  );
                })}
            </div>
          );
        });

      const renderSectionBanner = (
        sectionKey,
        accent,
        label,
        groups,
        itemCount,
        deletableIds,
      ) => {
        const categoryNames = groups.map((group) => group.categoryName);
        const allCollapsed = categoryNames.every((name) =>
          closedCategories.has(`${sectionKey}:${name}`),
        );
        const sectionOpen = isSearching || openSections[sectionKey];
        return (
          <SectionBanner $accent={accent}>
            <SectionToggleButton
              type="button"
              $accent={accent}
              $open={sectionOpen}
              onClick={() => !isSearching && toggleSection(sectionKey)}
              aria-expanded={sectionOpen}
            >
              <ChevronIcon />
              {`${label} (${itemCount})`}
            </SectionToggleButton>
            {!isSearching && openSections[sectionKey] && (
              <>
                <IconButton
                  icon={CollapseAllIcon}
                  open={!allCollapsed}
                  accent={accent}
                  altName={t(
                    allCollapsed
                      ? "item.expandAllCategories"
                      : "item.collapseAllCategories",
                    { section: label },
                  )}
                  clicked={() => toggleAllInSection(sectionKey, categoryNames)}
                />
                {sectionKey === "done" && deletableIds.length > 0 && (
                  <IconButton
                    icon={DeleteIcon}
                    accent={accent}
                    altName={t("item.clearDone")}
                    clicked={() => onClearDone(deletableIds)}
                  />
                )}
              </>
            )}
          </SectionBanner>
        );
      };

      return (
        <div>
          <DeleteModal
            visible={isDeleteModalVisible}
            confirm={confirmDelete}
            cancel={cancelDelete}
            listItemDeleting={listItems[listItemDeletingKey]}
          />
          <DeleteModal
            visible={isClearDoneModalVisible}
            confirm={confirmClearDone}
            cancel={cancelClearDone}
            caption={t("item.clearDoneCaption")}
            countLabel={t("item.clearDoneCountLabel", {
              count: clearDoneCount,
            })}
            warning={
              clearDoneUncataloguedNames.length > 0
                ? t("item.clearDoneWarning", {
                    items: clearDoneUncataloguedNames.join(", "),
                  })
                : undefined
            }
          />
          {triggerRow}
          {isSearching &&
            activeGroups.length === 0 &&
            doneGroups.length === 0 && (
              <EmptyMessage>{t("item.noSearchResults")}</EmptyMessage>
            )}
          {activeGroups.length > 0 &&
            renderSectionBanner(
              "active",
              "ink",
              t("item.activeHeading"),
              activeGroups,
              activeItemCount,
              [],
            )}
          {(isSearching || openSections.active) &&
            renderGroups(activeGroups, "active")}
          {doneGroups.length > 0 && (
            <>
              {renderSectionBanner(
                "done",
                "fresh",
                t("item.doneHeading"),
                doneGroups,
                doneItemCount,
                deletableDoneIds,
              )}
              {(isSearching || openSections.done) &&
                renderGroups(doneGroups, "done")}
            </>
          )}
        </div>
      );
    }

    if (loadingListItems) return null;

    return (
      <EmptyMessage>
        <Trans i18nKey="item.listEmpty" values={{ name: currentListName }}>
          Zoznam <strong>{{ name: currentListName }}</strong> je prázdny
        </Trans>
        {triggerRow}
        <InitialEmptyList />
      </EmptyMessage>
    );
  };

  return <StyledListOfItems>{getContent()}</StyledListOfItems>;
}

export default ListOfItems;
