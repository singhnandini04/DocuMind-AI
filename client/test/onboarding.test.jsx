import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import App from "../src/App";
import { AuthProvider } from "../src/context/AuthContext";
import { getApiKeyStatus, saveApiKey } from "../src/api/apiKeyApi";

vi.mock("../src/api/apiKeyApi", () => ({
  getApiKeyStatus: vi.fn(), saveApiKey: vi.fn(), deleteApiKey: vi.fn(),
}));
vi.mock("../src/api/notificationApi", () => ({
  getNotifications: vi.fn(async () => ({ notifications: [] })),
}));
vi.mock("../src/api/guestSessionApi", () => ({
  getGuestSession: vi.fn(async () => ({ session: null })),
}));
vi.mock("@react-oauth/google", () => ({ GoogleLogin: () => null }));
vi.mock("../src/hooks/usePWAUpdate", () => ({ usePWAUpdate: () => ({ needRefresh: false }) }));

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {},
  }));
  getApiKeyStatus.mockResolvedValue({ success: true, hasKey: false, deviceReceipt: "guest" });
  saveApiKey.mockResolvedValue({ success: true });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test("a guest can save a key and reach document upload", async () => {
  render(<AuthProvider><App /></AuthProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Get Started" }));
  getApiKeyStatus.mockResolvedValue({ success: true, hasKey: true, deviceReceipt: "guest" });
  fireEvent.change(screen.getByPlaceholderText(/AIzaSy/), { target: { value: "AQ.test-only" } });
  fireEvent.click(screen.getByText("Save & Continue"));
  // The first workspace render also loads and transforms the lazy React chunk.
  expect(await screen.findByText("Select Documents / Images", {}, { timeout: 4000 })).toBeTruthy();
  expect(saveApiKey).toHaveBeenCalledWith("AQ.test-only");
});

test("backend outages do not prompt guests to submit API keys", async () => {
  getApiKeyStatus.mockRejectedValueOnce(new Error("offline"));
  render(<AuthProvider><App /></AuthProvider>);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByPlaceholderText(/AIzaSy/)).toBeNull();
});

test("an account without a saved key can sign out without entering one", async () => {
  localStorage.setItem("app_jwt_token", "test");
  localStorage.setItem("app_user", JSON.stringify({ id: "test-user", name: "User" }));
  render(<AuthProvider><App /></AuthProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));
  expect(await screen.findByRole("button", { name: "Get Started" })).toBeTruthy();
  expect(localStorage.getItem("app_jwt_token")).toBeNull();
});
