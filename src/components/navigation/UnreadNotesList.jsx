import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";

const Heading = styled.p`
  margin: 0;
  padding: 8px 14px 4px;
  font-size: 0.78rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.textMuted};
  text-transform: uppercase;
  letter-spacing: 0.02em;
`;

const List = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
`;

const Row = styled.li`
  display: block;
`;

const RowButton = styled.button`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 100%;
  box-sizing: border-box;
  text-align: left;
  padding: 8px 14px;
  border: none;
  background: none;
  cursor: pointer;
  font: inherit;
  color: ${(props) => props.theme.colors.text};

  &:hover {
    background: ${(props) => props.theme.colors.surfaceSunken};
  }
`;

const ItemText = styled.span`
  font-size: 0.88rem;
  font-weight: 500;
`;

const ListName = styled.span`
  font-size: 0.78rem;
  color: ${(props) => props.theme.colors.textMuted};
`;

function UnreadNotesList({ items, onSelect }) {
  const { t } = useTranslation();

  if (!items || items.length === 0) return null;

  return (
    <div>
      <Heading>{t("nav.unreadNotesHeading")}</Heading>
      <List>
        {items.map((entry) => (
          <Row key={`${entry.listId}-${entry.itemId}`}>
            <RowButton type="button" onClick={() => onSelect(entry)}>
              <ItemText>{entry.itemText}</ItemText>
              <ListName>{entry.listName}</ListName>
            </RowButton>
          </Row>
        ))}
      </List>
    </div>
  );
}

export default UnreadNotesList;
