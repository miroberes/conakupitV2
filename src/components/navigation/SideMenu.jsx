import React from "react";
import styled from "styled-components";
import NavigationItems from "./NavigationItems";
import UnreadNotesList from "./UnreadNotesList";
import Backdrop from "../ui/Backdrop";

const StyledSideMenu = styled.div`
  position: fixed;
  max-width: 75%;
  min-width: 200px;
  height: 100%;
  left: 0;
  top: 0;
  z-index: 200;
  background-color: ${(props) => props.theme.colors.surface};
  border-right: 1px solid ${(props) => props.theme.colors.border};
  padding: 24px 20px;
  box-sizing: border-box;

  @media (min-width: 500px) {
    display: none;
  }
`;

function SideMenu({
  isAuthenticated,
  close,
  unreadNoteItems = [],
  onSelectUnreadItem,
}) {
  const handleSelectUnreadItem = (entry) => {
    onSelectUnreadItem(entry);
    close();
  };

  return (
    <>
      <Backdrop clicked={close} />
      <StyledSideMenu>
        <UnreadNotesList
          items={unreadNoteItems}
          onSelect={handleSelectUnreadItem}
        />
        <NavigationItems
          close={close}
          isAuthenticated={isAuthenticated}
          unreadNoteItems={unreadNoteItems}
          onSelectUnreadItem={onSelectUnreadItem}
          showUnreadNotes={false}
        />
      </StyledSideMenu>
    </>
  );
}

export default SideMenu;
