// Purpose: Loads a saved session into the document workspace.

import { useState, useEffect, useRef, useCallback } from "react";
import { getSessionById } from "../api/sessionApi";

export function useSessionLoader({
  token,
  preloadedSession,
  setCurrentSessionId,
  setCurrentSessionTitle,
  setProcessedDocs,
  setProcessedFileNames,
  setSelectedIds,
  setIsProcessed,
  setNeedsProcessing,
  setFiles,
  setCachedResults,
  setAiResult,
  setActiveMode,
  setPreloadedChatHistory,
  setShowChat,
  setMenuOpen,
  setError,
  setGlossary,
}) {
  const [isLoadingPreload, setIsLoadingPreload] = useState(false);

  // Loads any past session into the current view — used both when
  // App.jsx passes a `preloadedSession` id (mobile history sidebar) and
  // when a session is clicked directly from the desktop sidebar.
  const request = useRef(0);
  const loadSessionById = useCallback(async (sessionId) => {
    const version = ++request.current;
    try {
      setIsLoadingPreload(true);
      setError("");

      const data = await getSessionById(sessionId, token);
      if (version !== request.current) return;
      const session = data.session;

      setCurrentSessionId(session.id);
      setCurrentSessionTitle(session.title || null);
      setProcessedDocs(
        session.documents.map((d, i) => ({
          id: `preloaded-${i}`,
          fileName: d.fileName,
          displayName: d.displayName || d.fileName,
          mimetype: d.mimetype,
          chunkCount: d.chunkCount,
        })),
      );
      setProcessedFileNames(
        session.documents.map((d) => d.displayName || d.fileName),
      );
      setSelectedIds(session.documents.map((_, i) => `preloaded-${i}`));
      setIsProcessed(true);
      setNeedsProcessing(false);
      setFiles([]);

      const preloadedCache = {};
      ["summary", "notes", "explain"].forEach((type) => {
        if (session.responses?.[type]?.result) {
          const cacheKey = `${type}_${session.documents
            .map((_, i) => `preloaded-${i}`)
            .sort()
            .join(",")}`;
          preloadedCache[cacheKey] = {
            result: session.responses[type].result,
            glossary: session.responses[type].glossary || [],
            // Older cached responses were always generated from the full
            // session — this keeps the "generated from" label accurate
            // for them until the user regenerates with a subset.
            sourceFileNames: session.documents.map((d) => d.fileName),
          };
        }
      });

      // Restore results generated from a SPECIFIC subset of documents too —
      // maps each saved fileName back to its matching "preloaded-i" id
      // (same index-based scheme used above) so the cache key lines up
      // exactly with what generateContent() computes when that subset
      // is reselected, letting it load instantly instead of regenerating.
      (session.scopedResponses || []).forEach((entry) => {
        const matchingIds = entry.fileNames
          .map((fn) => {
            const idx = session.documents.findIndex((d) => d.fileName === fn);
            return idx !== -1 ? `preloaded-${idx}` : null;
          })
          .filter(Boolean);

        if (matchingIds.length === 0) return;

        const cacheKey = `${entry.type}_${[...matchingIds].sort().join(",")}`;
        preloadedCache[cacheKey] = {
          result: entry.result,
          glossary: entry.glossary || [],
          sourceFileNames: entry.fileNames,
        };
      });

      setCachedResults(preloadedCache);
      setAiResult("");
      setGlossary([]);
      setActiveMode(null);

      const savedMessages = (session.chatHistory || []).map((m) => ({
        role: m.role,
        content: m.content,
        sources: m.sources || [],
      }));
      setPreloadedChatHistory(savedMessages);

      // Land directly in the full-screen view, same as a fresh upload.
      setShowChat(true);
      setMenuOpen(false);
    } catch {
      if (version === request.current) setError("Failed to load this session.");
    } finally {
      if (version === request.current) setIsLoadingPreload(false);
    }
  }, [token, setCurrentSessionId, setCurrentSessionTitle, setProcessedDocs, setProcessedFileNames,
    setSelectedIds, setIsProcessed, setNeedsProcessing, setFiles, setCachedResults, setAiResult,
    setActiveMode, setPreloadedChatHistory, setShowChat, setMenuOpen, setError, setGlossary]);

  // ── LOAD A PRELOADED SESSION (from App.jsx's mobile history sidebar) ──
  useEffect(() => {
    if (!preloadedSession) return;
    const timer = window.setTimeout(() => loadSessionById(preloadedSession), 0);
    return () => window.clearTimeout(timer);
  }, [preloadedSession, loadSessionById]);

  return { isLoadingPreload, loadSessionById, cancelLoad: () => { request.current++; setIsLoadingPreload(false); } };
}
