import * as real from "./listInvites.real";
import * as mock from "./listInvites.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const {
  createListInvite,
  subscribeToIncomingListInvites,
  subscribeToOutgoingListInvites,
  acceptListInvite,
  declineListInvite,
  revokeListInvite,
} = impl;
