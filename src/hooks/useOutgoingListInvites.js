import { useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { subscribeToOutgoingListInvites } from "../services/listInvites";

export function useOutgoingListInvites(listId) {
  const { user } = useAuth();
  const [invites, setInvites] = useState([]);

  useEffect(() => {
    if (!listId || !user?.uid) {
      setInvites([]);
      return undefined;
    }
    const unsub = subscribeToOutgoingListInvites(
      listId,
      user.uid,
      setInvites,
      () => {
        // A transient failure just means the pending list is stale for a
        // render — not worth a UI error.
      },
    );
    return () => unsub();
  }, [listId, user?.uid]);

  return invites;
}
