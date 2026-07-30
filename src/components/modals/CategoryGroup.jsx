import React, { useState } from "react";
import styled from "styled-components";
import { ChevronIcon } from "../ui/icons";

const Section = styled.div`
  border-bottom: 1px solid ${(props) => props.theme.colors.border};

  &:last-child {
    border-bottom: none;
  }
`;

const Header = styled.button`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  background: none;
  border: none;
  padding: 10px 4px;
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
  font-size: 0.88rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
`;

const Body = styled.div`
  padding-bottom: 6px;
`;

function CategoryGroup({ category, children }) {
  const [open, setOpen] = useState(false);

  return (
    <Section>
      <Header
        type="button"
        $open={open}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
      >
        <HeadingText>{category}</HeadingText>
        <ChevronIcon />
      </Header>
      {open && <Body>{children}</Body>}
    </Section>
  );
}

export default CategoryGroup;
