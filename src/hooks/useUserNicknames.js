import { useEffect, useState } from "react";
import { fetchNicknames } from "../services/auth";

export function useUserNicknames(uids) {
  const key = [...new Set(uids)].sort().join(",");
  const [nicknames, setNicknames] = useState({});

  useEffect(() => {
    if (!key) {
      setNicknames({});
      return undefined;
    }
    let cancelled = false;
    fetchNicknames(key.split(",")).then(
      (result) => {
        if (!cancelled) setNicknames(result);
      },
      () => {
        // A transient fetch failure just means the nickname tag doesn't
        // show up this render — not worth surfacing as a UI error.
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key]);

  return nicknames;
}
