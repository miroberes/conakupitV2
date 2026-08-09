import { useState } from "react";
import { useAuth } from "../contexts/AuthContext";

export function useNicknameClaim({ initialNickname = "", onSuccess } = {}) {
  const { updateNickname } = useAuth();
  const [nickname, setNickname] = useState(initialNickname);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await updateNickname(nickname);
      if (onSuccess) onSuccess();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return { nickname, setNickname, error, submitting, submit };
}
