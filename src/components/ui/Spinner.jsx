import React from "react";
import styled, { keyframes } from "styled-components";
import { useTranslation } from "react-i18next";

const spin = keyframes`
  to { transform: rotate(360deg); }
`;

const SpinnerWrapper = styled.div`
  width: 100%;
  padding: 24px 0;
  display: flex;
  justify-content: center;
`;

const Ring = styled.div`
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 2.5px solid ${(props) => props.theme.colors.border};
  border-top-color: ${(props) => props.theme.colors.ink};
  animation: ${spin} 0.7s linear infinite;

  @media (prefers-reduced-motion: reduce) {
    animation-duration: 1.6s;
  }
`;

function Spinner() {
  const { t } = useTranslation();
  return (
    <SpinnerWrapper role="status" aria-label={t("spinner.loading")}>
      <Ring />
    </SpinnerWrapper>
  );
}

export default Spinner;
