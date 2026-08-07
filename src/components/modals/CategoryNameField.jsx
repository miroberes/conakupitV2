import React from "react";
import styled from "styled-components";
import Input from "../ui/Input";

const SuggestionList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
`;

const SuggestionChip = styled.button`
  background: ${(props) => props.theme.colors.surfaceSunken};
  border: none;
  border-radius: ${(props) => props.theme.radius.sm};
  padding: 4px 10px;
  cursor: pointer;
  font: inherit;
  font-size: 0.82rem;
  color: ${(props) => props.theme.colors.text};

  &:hover {
    background: ${(props) => props.theme.colors.inkTint};
    color: ${(props) => props.theme.colors.ink};
  }
`;

const SuggestionDivider = styled.hr`
  width: 100%;
  border: none;
  border-top: 1px solid ${(props) => props.theme.colors.border};
  margin: 2px 0;
`;

const PickerContent = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
`;

const sortAlpha = (list) => list.slice().sort((a, b) => a.localeCompare(b));

function CategoryNameField({
  value,
  onChange,
  categories,
  placeholder,
  excludeCategory,
  onSelect,
}) {
  const trimmedValue = value.trim();
  const pool = excludeCategory
    ? categories.filter((c) => c !== excludeCategory)
    : categories;
  const lowerTrimmedValue = trimmedValue.toLowerCase();

  const matchingSuggestions = lowerTrimmedValue
    ? sortAlpha(
        pool.filter((c) => c.toLowerCase().startsWith(lowerTrimmedValue)),
      )
    : [];
  const restSuggestions = lowerTrimmedValue
    ? sortAlpha(
        pool.filter((c) => !c.toLowerCase().startsWith(lowerTrimmedValue)),
      )
    : sortAlpha(pool);

  const renderChips = (list) =>
    list.map((c) => (
      <SuggestionChip
        key={c}
        type="button"
        onClick={() => {
          onChange(c);
          onSelect?.(c);
        }}
      >
        {c}
      </SuggestionChip>
    ));

  return (
    <PickerContent>
      <Input
        placeholder={placeholder}
        value={value}
        inputChanged={(e) => onChange(e.target.value)}
      />
      {matchingSuggestions.length > 0 && (
        <SuggestionList>{renderChips(matchingSuggestions)}</SuggestionList>
      )}
      {matchingSuggestions.length > 0 && restSuggestions.length > 0 && (
        <SuggestionDivider />
      )}
      {restSuggestions.length > 0 && (
        <SuggestionList>{renderChips(restSuggestions)}</SuggestionList>
      )}
    </PickerContent>
  );
}

export default CategoryNameField;
