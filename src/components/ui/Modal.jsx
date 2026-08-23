import styled from "styled-components";
import { useTranslation } from "react-i18next";
import IconButton from "./IconButton";
import { CloseIcon } from "./icons";

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 2000;
  background-color: rgba(20, 19, 18, 0.4);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 4vh 16px;
  overflow-y: auto;
`;

const ModalInner = styled.div`
  width: 100%;
  max-width: ${(props) => (props.$wide ? "600px" : "440px")};
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  position: relative;
  background: ${(props) => props.theme.colors.surface};
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.lg};
  box-shadow: ${(props) => props.theme.shadow};
  overflow: hidden;
`;

const CloseButtonWrapper = styled.div`
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 1;
`;

const ModalContent = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 20px 52px 20px 20px;
`;

const ModalFooter = styled.div`
  flex-shrink: 0;
  border-top: 1px solid ${(props) => props.theme.colors.border};
  background: ${(props) => props.theme.colors.surface};
  padding: 12px 20px 20px;
`;

function Modal({ onClose, wide, footer, children }) {
  const { t } = useTranslation();

  return (
    <Overlay onClick={onClose}>
      <ModalInner
        $wide={wide}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <CloseButtonWrapper>
          <IconButton
            icon={CloseIcon}
            altName={t("common.close")}
            clicked={onClose}
          />
        </CloseButtonWrapper>
        <ModalContent>{children}</ModalContent>
        {footer && <ModalFooter>{footer}</ModalFooter>}
      </ModalInner>
    </Overlay>
  );
}

export default Modal;
