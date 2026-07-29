import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import spinnerImg from "../../assets/spinnerRight.gif";

const SpinnerWrapper = styled.div`
  width: 100%;
  text-align: center;
`;

function Spinner() {
  const { t } = useTranslation();
  return (
    <SpinnerWrapper>
      <img src={spinnerImg} alt={t("spinner.loading")} />
    </SpinnerWrapper>
  );
}

export default Spinner;
