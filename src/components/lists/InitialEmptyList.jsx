import React from 'react';
import ListRow from './ListRow';

function InitialEmptyList() {
  return new Array(10).fill(' ').map((_, index) => <ListRow key={index} />);
}

export default InitialEmptyList;
