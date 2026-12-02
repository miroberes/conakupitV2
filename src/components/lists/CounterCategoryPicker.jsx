import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Input from "../ui/Input";
import { compareNames } from "../../utils/counterText";

const NEW_CATEGORY = "__new__";

const Picker = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
`;

const Select = styled.select`
  width: 100%;
  height: 40px;
  box-sizing: border-box;
  padding: 0 10px;
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.md};
  background: ${(props) => props.theme.colors.surface};
  color: ${(props) => props.theme.colors.text};
  font: inherit;
  font-size: 0.9rem;
`;

// Picks a category by NAME, the way the shopping flow does: the caller turns
// the name into an id with resolveCategoryId (reusing an own/system category
// or creating a personal one). "" means no category.
function CounterCategoryPicker({ names, value, onChange }) {
  const { t } = useTranslation();
  const [isCreating, setIsCreating] = useState(false);

  const options = [...names].sort(compareNames);
  // A current value that is not among the suggestions (e.g. a category that
  // is no longer offered) still has to be selectable, or the select would
  // silently show the wrong option.
  if (value && !isCreating && !options.includes(value)) options.push(value);

  const handleSelect = (event) => {
    const selected = event.target.value;
    if (selected === NEW_CATEGORY) {
      setIsCreating(true);
      onChange("");
    } else {
      setIsCreating(false);
      onChange(selected);
    }
  };

  return (
    <Picker>
      <Select
        aria-label={t("counter.categoryLabel")}
        value={isCreating ? NEW_CATEGORY : value}
        onChange={handleSelect}
      >
        <option value="">{t("catalog.uncategorized")}</option>
        {options.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
        <option value={NEW_CATEGORY}>{t("counter.newCategory")}</option>
      </Select>
      {isCreating && (
        <Input
          placeholder={t("catalog.categoryPlaceholder")}
          value={value}
          inputChanged={(e) => onChange(e.target.value)}
        />
      )}
    </Picker>
  );
}

export default CounterCategoryPicker;
