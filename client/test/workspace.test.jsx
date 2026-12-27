import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ChatPanel from "../src/components/ChatPanel";
import { AuthProvider } from "../src/context/AuthContext";
import { useAuth } from "../src/context/useAuth";
import { askQuestion, askQuestionFromSession } from "../src/api/chatApi";
import UploadBox from "../src/components/UploadBox";
import { getSessionById } from "../src/api/sessionApi";
import AuthorCredit from "../src/components/AuthorCredit";

vi.mock("../src/api/sessionApi", () => ({
  getAllSessions: vi.fn(async () => ({ sessions: [] })),
  getSessionById: vi.fn(async id => ({ session: { id, title: "Saved lecture",
    documents: [{ fileName: "notes.txt" }], chatHistory: [] } })),
}));

vi.mock("../src/api/chatApi", () => ({
  askQuestion: vi.fn(async () => ({ answer: "Fresh answer" })),
  askQuestionFromSession: vi.fn(async () => ({ answer: "Saved answer" })),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

const selection = { selectedIds: ["one"], selectedFileNames: ["notes.txt"] };
async function send() {
  const box = screen.getByRole("textbox");
  fireEvent.change(box, { target: { value: "Summary?" } });
  fireEvent.click(screen.getByRole("button", { name: "Send question" }));
  await waitFor(() => expect(box.value).toBe(""));
}

test("same filenames in another session do not reuse a cached answer", async () => {
  const view = render(<ChatPanel {...selection} token="test" currentSessionId="first" />);
  await send();
  await send();
  expect(askQuestionFromSession).toHaveBeenCalledTimes(1);
  view.rerender(<ChatPanel {...selection} token="test" currentSessionId="second" />);
  await send();
  expect(askQuestionFromSession).toHaveBeenCalledTimes(2);
  expect(askQuestionFromSession).toHaveBeenLastCalledWith("Summary?", "second", [], "test", ["notes.txt"]);
});

test("guest chat sends the active batch together with selected document IDs", async () => {
  render(<ChatPanel {...selection} currentBatchId="upload" />);
  await send();
  expect(askQuestion).toHaveBeenCalledWith("Summary?", ["one"], [], "upload");
});

test("an empty selection blocks chat", () => {
  render(<ChatPanel selectedIds={[]} currentSessionId="first" token="test" />);
  expect(screen.getByRole("textbox").disabled).toBe(true);
  expect(screen.getByRole("button", { name: "Send question" }).disabled).toBe(true);
});

function Identity() {
  const { user, login, logout } = useAuth();
  return <><input aria-label="draft" /><button onClick={() => user ? logout() : login("test", { id: "one" })}>
    {user ? "Logout" : "Login"}
  </button></>;
}

test("account changes clear in-memory workspace state and sign-out clears stored credentials", () => {
  render(<AuthProvider><Identity /></AuthProvider>);
  const field = () => screen.getByLabelText("draft");
  fireEvent.change(field(), { target: { value: "guest work" } });
  fireEvent.click(screen.getByText("Login"));
  expect(field().value).toBe("");
  fireEvent.change(field(), { target: { value: "private work" } });
  fireEvent.click(screen.getByText("Logout"));
  expect(field().value).toBe("");
  expect(localStorage.getItem("app_jwt_token")).toBeNull();
});

test("the project credits stay visible", () => {
  render(<AuthorCredit />);
  expect(screen.getByText("Nandini Singh")).toBeTruthy();
});

test("closing and reopening the same saved session triggers a fresh load", async () => {
  const closed = vi.fn();
  const props = { preloadedSession: "lesson", onSessionClosed: closed };
  const view = render(<AuthProvider><UploadBox {...props} /></AuthProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Close session" }));
  expect(closed).toHaveBeenCalledOnce();
  view.rerender(<AuthProvider><UploadBox {...props} preloadedSession={null} /></AuthProvider>);
  view.rerender(<AuthProvider><UploadBox {...props} /></AuthProvider>);
  await waitFor(() => expect(getSessionById).toHaveBeenCalledTimes(2));
});
