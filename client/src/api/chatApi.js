// Purpose: Sends document-grounded chat messages to the backend.

import httpClient from "./httpClient";

export const askQuestion = async (
  question,
  selectedDocumentIds = [],
  history = [],
  batchId
) => {
  const response = await httpClient.post("/ai/chat", {
    question,
    selectedDocumentIds,
    batchId,
    history,
  });
  return response.data;
};

export const askQuestionFromSession = async (
  question,
  sessionId,
  history = [],
  token = "",
  selectedFileNames = [] // narrows retrieval to only these files, if provided
) => {
  const response = await httpClient.post(
    "/ai/chat-from-session",
    { question, sessionId, history, selectedFileNames },
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
  return response.data;
};
