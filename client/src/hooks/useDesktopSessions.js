// Purpose: Manages desktop session navigation and saved-session state.

import { useState, useEffect } from "react";
import { getAllSessions, deleteSession } from "../api/sessionApi";

export function useDesktopSessions({ user, token, isFullScreenOpen, currentSessionId }) {
  const [deskSessions, setDeskSessions] = useState([]);
  const [loadedScope, setLoadedScope] = useState(null);
  const deskSessionsLoading = !!user && loadedScope !== currentSessionId;

  useEffect(() => {
    if (!isFullScreenOpen || !user || !token) return;
    let active = true;
    getAllSessions(token)
      .then(data => { if (active) setDeskSessions(data.sessions); })
      .catch(() => {})
      .finally(() => { if (active) setLoadedScope(currentSessionId); });
    return () => { active = false; };
  }, [isFullScreenOpen, token, user, currentSessionId]);

  const handleDeleteDeskSession = async (e, sessionId) => {
    e.stopPropagation();
    try {
      await deleteSession(sessionId, token);
      setDeskSessions((prev) => prev.filter((s) => s.id !== sessionId));
      return true;
    } catch {
      // Non-blocking.
    }
  };

  return { deskSessions, deskSessionsLoading, handleDeleteDeskSession };
}
