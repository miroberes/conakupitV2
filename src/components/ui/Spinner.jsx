import React from 'react';
import styled from 'styled-components';
import spinnerImg from '../../assets/spinnerRight.gif';

const SpinnerWrapper = styled.div`
  width: 100%;
  text-align: center;
`;

function Spinner() {
  return (
    <SpinnerWrapper>
      <img src={spinnerImg} alt="Loading..." />
    </SpinnerWrapper>
  );
}

export default Spinner;
