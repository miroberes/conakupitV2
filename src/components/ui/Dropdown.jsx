import styled from "styled-components";

// Anchored to the trigger's left edge by default so it grows rightward,
// staying inside the narrow mobile side-menu column. From the 500px
// breakpoint up, the nav cluster is packed against the header's right
// edge (see Header/NavigationItems), so anchoring right keeps it there
// instead of drifting toward the header's left edge.
const Dropdown = styled.div`
  position: absolute;
  left: 0;
  top: 100%;
  margin-top: 4px;
  background: ${(props) => props.theme.colors.surface};
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.md};
  box-shadow: ${(props) => props.theme.shadow};
  white-space: nowrap;
  z-index: 100;
  overflow: hidden;

  @media (min-width: 500px) {
    left: auto;
    right: 0;
  }

  a,
  button {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    box-sizing: border-box;
    text-align: left;
    padding: 10px 14px;
    text-decoration: none;
    background: none;
    border: none;
    cursor: pointer;
    font: inherit;
    font-size: 0.88rem;
    color: ${(props) => props.theme.colors.textMuted};

    &:hover {
      background: ${(props) => props.theme.colors.surfaceSunken};
      color: ${(props) => props.theme.colors.text};
    }

    svg {
      width: 16px;
      height: 16px;
    }
  }
`;

export default Dropdown;
