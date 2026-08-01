import React, { useEffect, useState } from "react";
import styled from "styled-components";
import { ChevronIcon } from "../ui/icons";

const Wrapper = styled.div`
  margin-bottom: 8px;
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.sm};
`;

const ToggleButton = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  background: ${(props) => props.theme.colors.surfaceSunken};
  border: none;
  border-radius: ${(props) => props.theme.radius.sm};
  padding: 10px 12px;
  cursor: pointer;
  font: inherit;
  text-align: left;

  svg {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }
`;

const HeadingText = styled.span`
  font-size: 0.95rem;
  font-weight: 700;
  color: ${(props) => props.theme.colors.text};
`;

const Body = styled.div`
  padding: 0 8px;
`;

function CatalogSection({ title, count, forceOpenSignal, children }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (forceOpenSignal) setOpen(true);
  }, [forceOpenSignal]);

  return (
    <Wrapper>
      <ToggleButton
        type="button"
        $open={open}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
      >
        <ChevronIcon />
        <HeadingText>
          {count === undefined ? title : `${title} (${count})`}
        </HeadingText>
      </ToggleButton>
      {open && <Body>{children}</Body>}
    </Wrapper>
  );
}

export default CatalogSection;
