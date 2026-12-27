export const chatCacheKey = (scope, ids, question) =>
  JSON.stringify([scope, [...ids].sort(), question.trim().toLowerCase()]);
