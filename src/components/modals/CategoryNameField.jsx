import React from "react";
import styled from "styled-components";
import Input from "../ui/Input";

const SuggestionList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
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

function CategoryNameField({
  value,
  onChange,
  categories,
  placeholder,
  excludeCategory,
}) {
  const trimmedValue = value.trim();
  const pool = excludeCategory
    ? categories.filter((c) => c !== excludeCategory)
    : categories;
  const suggestions = (
    trimmedValue
      ? pool.filter((c) => c.toLowerCase().includes(trimmedValue.toLowerCase()))
      : pool
  )
    .slice()
    .sort((a, b) => a.localeCompare(b));

  return (
    <>
      <Input
        placeholder={placeholder}
        value={value}
        inputChanged={(e) => onChange(e.target.value)}
      />
      {suggestions.length > 0 && (
        <SuggestionList>
          {suggestions.map((c) => (
            <SuggestionChip key={c} type="button" onClick={() => onChange(c)}>
              {c}
            </SuggestionChip>
          ))}
        </SuggestionList>
      )}
    </>
  );
}

export default CategoryNameField;
