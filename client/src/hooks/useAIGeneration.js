// Purpose: Manages AI generation, result state, and related errors.

import { useState, useRef, useLayoutEffect, useCallback } from "react";
import { generateAI, generateAIFromSession } from "../api/aiApi";
import { updateSessionResponse } from "../api/sessionApi";

export function useAIGeneration({
  user,
  token,
  selectedIds,
  selectedFileNames,
  cachedResults,
  setCachedResults,
  setAiResult,
  setGlossary,
  setActiveMode,
  setError,
  setSourceFileNames,
  currentSessionId,
  currentBatchId,
  setMenuOpen,
}) {
  const [aiLoading, setAiLoading] = useState(false);
  const [analysisStage, setAnalysisStage] = useState("");

  const request = useRef(0);
  const cancelGeneration = useCallback(() => {
    request.current++;
    setAiLoading(false);
    setAnalysisStage("");
  }, []);
  useLayoutEffect(() => cancelGeneration, [currentSessionId, currentBatchId, cancelGeneration]);

  const generateContent = async (type) => {
    const version = ++request.current;
    if (selectedIds.length === 0) {
      setError("Please select at least one document to analyze.");
      return;
    }

    const cacheKey = `${type}_${[...selectedIds].sort().join(",")}`;
    if (cachedResults[cacheKey]) {
      setAiLoading(false);
      setAiResult(cachedResults[cacheKey].result);
      setGlossary(cachedResults[cacheKey].glossary || []);
      setSourceFileNames(cachedResults[cacheKey].sourceFileNames || []);
      setActiveMode(type);
      return;
    }

    try {
      setError("");
      setAiLoading(true);
      setAnalysisStage("Analyzing documents...");
      setActiveMode(type);
      // Intentionally NOT clearing aiResult/glossary here — if a previous
      // result (different selection or mode) is already on screen, it stays
      // visible, dimmed, while this generates. Only replaced once the new
      // result actually arrives, so the panel never goes blank mid-toggle.

      let data;

      if (currentSessionId && token) {
        data = await generateAIFromSession(
          currentSessionId,
          type,
          token,
          selectedFileNames,
        );
      } else {
        data = await generateAI(currentBatchId, type, selectedIds);
      }

      if (version !== request.current) return;
      const glossaryData = data.glossary || [];
      setCachedResults((prev) => ({
        ...prev,
        [cacheKey]: { result: data.result, glossary: glossaryData, sourceFileNames: selectedFileNames },
      }));
      setAiResult(data.result);
      setGlossary(glossaryData);
      setSourceFileNames(selectedFileNames);

      if (user && token && currentSessionId) {
        try {
          await updateSessionResponse(
            currentSessionId,
            type,
            data.result,
            data.tokenBudget,
            token,
            glossaryData,
            selectedFileNames,
          );
        } catch (saveErr) {
          console.warn("Response save failed (non-blocking):", saveErr.message);
        }
      }
    } catch (err) {
      if (version !== request.current) return;
      // GUEST_LIMIT_REACHED already shows a clear full-screen modal
      // (see App.jsx) — no need to also show a redundant inline error.
      if (err.response?.data?.code !== "GUEST_LIMIT_REACHED") {
        setError(
          err.response?.data?.message ||
            "AI generation failed. Please try again.",
        );
      }
      // A genuine failure is the only case that clears the panel —
      // toggling selection or regenerating never lands here.
      setAiResult("");
      setGlossary([]);
      setSourceFileNames([]);
      setActiveMode(null);
    } finally {
      if (version === request.current) {
        setAiLoading(false);
        setAnalysisStage("");
      }
    }
  };

  const handleNavSelect = (type) => {
    setMenuOpen(false);
    if (type === null) {
      cancelGeneration();
      setActiveMode(null);
      return;
    }
    generateContent(type);
  };

  return { aiLoading, analysisStage, generateContent, handleNavSelect };
}
