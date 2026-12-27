
<div align="center">

# 📄 DocuMind AI

**Created by Nandini Singh**

### Turn documents into knowledge you can explore.

Upload documents, generate AI-assisted summaries and notes, and ask questions with answers grounded in your source material.

<p>
  <a href="#testing-and-deployment"><strong>Deployment</strong></a>
  &nbsp;•&nbsp;
  <a href="#getting-started"><strong>Getting Started</strong></a>
</p>

![DocuMind AI landing page](docs/screenshots/hero.png)

</div>

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Screenshots](#screenshots)
- [How It Works](#how-it-works)
- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Testing and deployment](#testing-and-deployment)
- [Environment Variables](#environment-variables)
- [API Overview](#api-overview)
- [Important Implementation Notes](#important-implementation-notes)
- [Known Limitations](#known-limitations)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [Author](#author)

---

## Overview

**DocuMind AI** is a full-stack document intelligence application. It helps users work with information inside PDFs, Word documents, PowerPoint presentations, text files, and images.

Instead of treating a document as a file that can only be read, DocuMind AI turns its extracted content into material users can explore. Users can generate a summary, create revision-friendly notes, request a beginner-friendly explanation, or ask questions through a Retrieval-Augmented Generation (RAG) chat interface.

The chat workflow retrieves relevant document chunks before generating an answer. Responses are designed to stay grounded in the uploaded material, and source references are displayed to help users inspect the context behind an answer.

## Features

### 1. Multi-format Document Upload

- Upload one or multiple files using drag-and-drop or the file picker.
- Supported formats: PDF, DOCX, PPTX, TXT, PNG, JPG, JPEG and WEBP. Convert older DOC and PPT files to DOCX or PPTX before uploading.
- Each batch accepts up to 10 uniquely named files, 25 MB per file and 8 MiB of extracted text in total.
- Extract text from PDFs, Word documents, PowerPoint files, and standalone images.
- Uses table-aware PDF extraction, Mammoth for DOCX, officeparser for PPTX, and Tesseract.js for image OCR.
- Detects documents with low extracted-text density and surfaces a warning instead of silently treating unreadable content as usable text.
- Generates human-readable document display names from extracted content.

### 2. AI-Powered Content Generation

Choose from three generation modes:

| Mode | Description |
|---|---|
| **Summary** | Produces a structured overview and highlights the main ideas. |
| **Notes** | Creates revision-friendly notes with clear sections, bullets, and emphasized terms. |
| **Explain** | Walks through the document content in accessible language. |

Generation uses the configured Gemini models in order. The implementation includes content-aware token budgeting, handling for oversized documents, and retry logic for empty or truncated responses.

Additional capabilities:

- Automatic glossary generation for difficult terms.
- Document-specific generation for multiple uploaded files.
- Caching of previously generated results.
- Adaptive content formatting based on document type.

### 3. RAG-Based Document Chat

- Ask natural-language questions about uploaded documents.
- Splits extracted text into overlapping chunks and creates embeddings.
- Uses MongoDB Atlas Vector Search to retrieve relevant content.
- Generates answers using retrieved context rather than sending the entire document for every chat question.
- Displays source citations with answers.
- Includes prompt-injection safeguards that treat document text as data, not as instructions.
- Supports retrieval across multiple selected documents.
- Caches repeated questions within a session.
- Provides fallback messaging when embeddings are unavailable.

![DocuMind AI chat interface](docs/screenshots/chat.png)

### 4. Accounts and Session History

- Optional Google sign-in; the application also supports anonymous use.
- Signed-in users can save upload batches as sessions.
- Saved sessions retain documents, generated content, and chat history.
- Reopening a saved session loads stored data rather than repeating the original AI generation requests.
- Anonymous work can be restored after a page refresh and saved after sign-in.
- Session titles can be generated with Groq, with a fallback when the service is unavailable.

### 5. API-Key Handling and Usage Controls

- Each user needs a Gemini API key. Guest keys belong to a signed device cookie. Signing in links the guest key to the account if it has no saved key. An existing account key takes precedence.
- User-provided keys are encrypted on the server using AES-256-GCM.
- Anonymous usage is limited to five lifetime requests, with enforcement based on device and IP information.
- AI endpoints are rate-limited to help protect API quotas.
- Security notifications can alert a signed-in user when a saved API key is detected from another device or account.

### 6. Responsive Interface and PWA Support

- Responsive layouts for desktop and mobile screens.
- Full-screen document chat with desktop sidebar navigation and mobile navigation.
- Glossary terms are available through hover interactions on desktop and tap interactions on mobile.
- Installable Progressive Web App (PWA) support using Workbox through `vite-plugin-pwa`.
- In-app update prompts when a new version is available.

## Screenshots

### Landing Page

![Landing page](docs/screenshots/hero.png)

### Document Notes and Glossary

![Notes and glossary](docs/screenshots/summary-glossary.png)

### AI Document Chat

![AI chat](docs/screenshots/chat.png)

### Mobile Interface

![Mobile interface](docs/screenshots/mobile.png)

---

## How It Works

At a high level, the application follows this workflow:

```mermaid
flowchart TD
    A[Upload documents] --> B[Extract text]
    B --> C{Choose an action}
    C --> D[Summary, Notes, or Explain]
    C --> E[Chunk document text]
    E --> F[Generate embeddings]
    F --> G[Store vectors in MongoDB Atlas]
    G --> H[Retrieve relevant chunks]
    H --> I[Generate grounded chat response]
    D --> J[Display result]
    I --> J
    J --> K[Optionally save session]
```

### RAG Pipeline

1. Extracted document text is split into chunks of approximately 6,000 characters with a 200-character overlap.
2. Each chunk is embedded using Google's `gemini-embedding-001` model with 768 dimensions.
3. Chunks and their embeddings are stored in MongoDB Atlas.
4. A user question is embedded and used to retrieve relevant chunks through Atlas Vector Search.
5. The retrieved context is passed to the generation model to produce an answer with source references.

The MongoDB Atlas Vector Search index must be configured as described in [Getting Started](#getting-started).

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS v4, Framer Motion, React Router |
| Backend | Node.js, Express 5 |
| Database | MongoDB Atlas, Mongoose, Atlas Vector Search |
| AI Generation | Google Gemini (configurable with `GEMINI_MODELS`) |
| Embeddings | Google `gemini-embedding-001` (768 dimensions) |
| Session Title Generation | Groq (`llama-3.1-8b-instant`) |
| Authentication | Google OAuth 2.0, JSON Web Tokens (JWT) |
| Document Processing | pdfjs-dist, Mammoth, officeparser, Tesseract.js |
| Security | Helmet, express-rate-limit, CORS allowlisting |
| PWA | vite-plugin-pwa, Workbox |

## Project Structure

```text
DocuMind-AI/
├── client/
│   ├── public/
│   └── src/
│       ├── api/              # API clients
│       ├── components/       # UI components
│       ├── constants/        # Shared constants
│       ├── context/          # React context and authentication
│       ├── hooks/            # Reusable application hooks
│       └── utils/            # Frontend helpers
├── docs/
│   └── screenshots/          # Application screenshots
├── server/
│   ├── config/               # Database configuration
│   ├── controllers/          # Request handlers
│   ├── middleware/           # Authentication and upload middleware
│   ├── models/               # Mongoose models
│   ├── routes/               # API routes
│   └── utils/                # Extraction, chunking, embeddings, retrieval
├── package.json              # Root development scripts
└── README.md
```

## Getting Started

Follow these steps to run the application locally.

### Prerequisites

- Node.js **22.13 or newer** and npm.
- A MongoDB Atlas cluster with transactions and Atlas Vector Search. A standalone MongoDB process cannot run the session transactions.
- A Google Gemini API key: [Google AI Studio](https://aistudio.google.com/apikey).
- A Google OAuth 2.0 client ID: [Google Cloud Console](https://console.cloud.google.com/).
- A Groq API key is optional and is used for AI-generated session titles.

### 1. Open the Project

Clone the repository or extract the project archive. Open a terminal in the folder that contains `client/`, `server/`, and the root `package.json`.

### 2. Install Dependencies

Run these commands from the project root:

```bash
npm ci --prefix client
npm ci --prefix server
npm ci
```

The root package installs `concurrently`, which is used to start the frontend and backend together.

### 3. Configure MongoDB Atlas

Create a MongoDB Atlas cluster and configure an Atlas Vector Search index for the `DocumentChunk` collection.

The index used by the application is named **`vector_index`** and must index the `embedding` field with **768 dimensions**.

Use [the index definition](server/config/vector-index.json) on the `documentchunks` collection. The filters must include `documentId`, `batchId`, `sessionId` and `fileName`. Wait for the index to finish building before testing chat. Existing deployments must add the batch filter before upgrading.

### 4. Configure Environment Variables

Copy [the server example](server/.env.example) to `server/.env` and [the client example](client/.env.example) to `client/.env`. Enter your MongoDB connection string and use the same Google OAuth **web** client ID in both files. Register the frontend origin in the OAuth client settings.

For a new installation, run this command separately for each of `JWT_SECRET`, `COOKIE_SECRET`, `API_KEY_ENCRYPTION_SECRET` and `KEY_FINGERPRINT_SECRET`. Store each value privately.

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Preserve existing encryption and fingerprint secrets when upgrading. A changed encryption secret makes existing keys unreadable. Old unsigned guest cookies are replaced and guests may need to enter their keys again. Saved account keys are selected by account ID.

Enter the Gemini API key in the app after startup. Google receives the key for verification and receives document content for embeddings, generation and chat. Setting `GROQ_API_KEY` also sends document excerpts to Groq for titles. Leave it blank to use local filename-based titles.

**Never commit `.env` files, API keys, database connection strings, or JWT secrets to Git.** Configure the corresponding production environment variables in your hosting provider as well.

### 5. Start the Application

From the project root, run:

```bash
npm run dev
```

This starts both services:

| Service | Local URL |
|---|---|
| Frontend | http://localhost:5173 |
| Backend | http://localhost:5000 |

---

## Testing and deployment

Run from the project root after installing all three packages.

```bash
npm run check
npm run audit
```

The checks run ESLint, Node integration tests, React tests and the Vite/PWA build. A production-mode smoke test then serves the built app on a temporary loopback port. The first integration run downloads a MongoDB test binary. Tests start a temporary loopback replica set with synthetic data. They simulate Google, Gemini and Atlas vector ranking. No production database or API keys are required for these tests.

### Container deployment

The root Dockerfile builds the web app and runs the API as a non-root user. The image serves both on one origin. The default port is 5000 and the host can set `PORT`. On Railway, [the service variables](https://docs.railway.com/builds/dockerfiles) supply the two declared build arguments. The included `railway.json` uses the database readiness endpoint before switching traffic.

1. Reserve a public HTTPS origin. Set `CLIENT_URL` to that origin without a trailing slash. Add the same origin under Authorized JavaScript origins in a [Google Web OAuth client](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid). Use its public ID as `GOOGLE_CLIENT_ID`. Provide both settings at build time and at runtime. Rebuild when either changes.
2. Use an Atlas database user limited to the application database. Set `MONGO_URI` with the database name, allow the service's outbound addresses in Atlas, and create the `vector_index` Vector Search index on `documentchunks` using [the definition](server/config/vector-index.json). Check your host's outbound IP support before choosing a plan.
3. Set `JWT_SECRET`, `COOKIE_SECRET`, `API_KEY_ENCRYPTION_SECRET` and `KEY_FINGERPRINT_SECRET` in the runtime secret store. Preserve the originals for an existing database. For a new database generate four independent random values. Never pass these or the database URI as Docker build arguments. Only the public Google client ID is bundled into the login UI.
4. Configure `TRUST_PROXY_HOPS` for the actual proxy chain. Deploy the directory containing the Dockerfile. Check readiness, then test login and AI features as described below. A Gemini key belongs in the app's key entry screen. `GROQ_API_KEY` is optional for title generation.

### Single-origin production deployment

1. Build from the repository root with the public HTTPS origin in `CLIENT_URL`, `VITE_API_BASE_URL=/api` and the production `VITE_GOOGLE_CLIENT_ID`. Run `npm run build` and keep `client/dist` next to the server package.
2. Set `NODE_ENV=production`, `SERVE_CLIENT=true` and `CLIENT_URL=https://your-host.example` with the real HTTPS origin and no trailing slash. Configure all server secrets in the host's secret store. Keep them out of the frontend bundle.
3. Start with `npm start`. Terminate HTTPS at a trusted reverse proxy. Set `TRUST_PROXY_HOPS` only when the proxy chain is known and direct access is blocked. Enforce request-size and timeout limits at the proxy and grant the server write access to its temporary uploads directory and OCR cache.
4. Check `GET /health/ready` for HTTP 200. Verify real Google login, key registration, upload, search and citations, saved history, sign-out and deletion with non-sensitive fixture files before going live. Confirm that a second browser cannot reopen the first account's data.
5. For a separate frontend deployment, set `SERVE_CLIENT=false` and route `/api` to your own server using a same-origin proxy, or use an HTTPS API on the same site via `VITE_API_BASE_URL`. The repository does not forward credentials to an external demo API. Set the frontend build’s `CLIENT_URL` to its public HTTPS origin for the canonical URL, social preview URLs, robots and sitemap.

A successful readiness check confirms database connectivity. It cannot verify the Atlas vector index or external provider credentials. Configure backups, monitoring and resource limits for your deployment. Before upgrading an existing database, back it up and review any permanent chunks orphaned by previous releases. The new deletion logic applies to future manual deletions and automatic eviction. It does not purge historical data on startup.

## Environment Variables

### Server (`server/.env`)

| Variable | Required | Purpose |
|---|---|---|
| `PORT` | No | Backend port. |
| `MONGO_URI` | Yes | MongoDB Atlas connection string. |
| `COOKIE_SECRET` | Yes | Signs the guest device cookie. |
| `KEY_FINGERPRINT_SECRET` | Yes | Detects duplicate API keys independently of encryption. |
| `GEMINI_MODELS` | No | Ordered list of distinct Gemini generation model names. |
| `SERVE_CLIENT` | No | Set to `true` to serve the built client alongside the API. |
| `TRUST_PROXY_HOPS` | No | Number of trusted reverse proxy hops. Defaults to zero. |
| `GOOGLE_CLIENT_ID` | Yes | Google OAuth client ID used by the server. |
| `JWT_SECRET` | Yes | Secret used to sign application JWTs. |
| `CLIENT_URL` | Yes | Frontend origin allowed by the server's CORS configuration. |
| `API_KEY_ENCRYPTION_SECRET` | Yes | Secret used to encrypt user-provided API keys. |
| `GROQ_API_KEY` | No | Enables AI-generated session titles. |

### Client (`client/.env`)

| Variable | Required | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | Yes | Base URL for the backend API. |
| `VITE_GOOGLE_CLIENT_ID` | Yes | Google OAuth client ID used by the frontend. |

All four server secrets must be distinct and at least 32 characters long.

---

## API Overview

All backend routes are prefixed with `/api`.

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/upload` | Upload files, extract text, and create embeddings. |
| `POST` | `/ai/generate` | Generate Summary, Notes, or Explain output for a fresh upload. |
| `POST` | `/ai/generate-from-session` | Generate content from a saved session. |
| `POST` | `/ai/chat` | Ask a question about a fresh upload. |
| `POST` | `/ai/chat-from-session` | Chat with a saved session and persist chat history. |
| `POST` | `/auth/google` | Verify Google sign-in and issue an application JWT. |
| `GET` | `/auth/me` | Get the authenticated user. |
| `POST` | `/sessions` | Save a session. |
| `GET` | `/sessions` | List the current user's sessions. |
| `GET` | `/sessions/:id` | Retrieve a session. |
| `PATCH` | `/sessions/:id` | Update a saved session response. |
| `DELETE` | `/sessions/:id` | Delete a session. |
| `POST` | `/apikey` | Save a user-provided Gemini API key. |
| `DELETE` | `/apikey` | Remove the key belonging to the current account or guest. |
| `GET` | `/apikey/status` | Check API-key status and guest usage. |
| `POST` | `/guest-session` | Save temporary anonymous work. |
| `GET` | `/guest-session` | Restore temporary anonymous work. |
| `DELETE` | `/guest-session` | Discard temporary anonymous work. |
| `POST` | `/guest-session/convert` | Convert a guest session after sign-in. |
| `GET` | `/notifications` | List user notifications. |
| `PATCH` | `/notifications/:id/read` | Mark a notification as read. |
| `DELETE` | `/notifications/:id` | Delete a notification. |

Fresh chat requires `batchId` and `selectedDocumentIds`. Saved chat and generation require a nonempty `selectedFileNames` list and the authenticated session ID.

The AI routes are rate-limited to help protect the configured model API quota.

## Important Implementation Notes

- **Upload ownership.** Temporary batches belong to one account or signed guest device and expire after 24 hours. Saving a session consumes the temporary batch and promotes its chunks in a single transaction.
- **Generation and chat use different context strategies.** Summary, Notes, and Explain use document-level content, while chat retrieves relevant chunks to keep each question focused.
- **Embeddings are deduplicated by content hash.** Re-uploading identical content can reuse existing embeddings instead of generating them again.
- **Temporary and saved data have different lifecycles.** Anonymous or unsaved upload data is temporary; signed-in users can save work as persistent sessions.
- **Multi-document retrieval is balanced.** Retrieval is performed across selected documents so that one document is less likely to dominate the context.

## Known Limitations

- OCR is available for standalone image uploads. Text inside images embedded within PDFs or PowerPoint files is not independently OCR-processed by the current extraction workflow.
- Rate limit counters are per backend process. Configure shared limits at the gateway before scaling to multiple instances.
- Anonymous work is temporary and is not retained indefinitely like a saved signed-in session.
- AI-generated content depends on external model APIs, configured credentials, and service availability. Answers should be checked against the cited source material for important decisions.

## Roadmap

Potential improvements include:

- [ ] Flashcard generation from uploaded documents.
- [ ] Quiz generation with answer keys.
- [ ] Important-question generation for revision.
- [ ] Streaming AI responses.
- [ ] Export summaries and notes to PDF or Markdown.
- [ ] More precise page-level source citations.
- [x] Automated regression and integration tests.

## Contributing

Issues, suggestions, and pull requests are welcome. Before contributing, open an issue to describe the proposed change.

1. Fork the repository.
2. Create a feature branch: `git checkout -b feature/your-feature`.
3. Commit your changes with a clear message.
4. Push the branch and open a pull request.

## Author

DocuMind AI was created by **Nandini Singh**.

---

<div align="center">

Built to make working with long documents more interactive and accessible.

</div>
