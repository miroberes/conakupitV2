import * as real from "./listSends.real";
import * as mock from "./listSends.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const {
  subscribeToIncomingListSends,
  createListSend,
  declineListSend,
  acceptListSend,
} = impl;
