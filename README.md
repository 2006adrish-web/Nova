# Nova Full-Stack Upgrade

Nova is now structured as a real full-stack social app:

- Static frontend in this folder: `index.html`, `home.html`, `profile.html`, `messages.html`, and the shared `script.js`
- Backend API in `backend/`
- MongoDB for persistent data
- Cloudinary for image/video storage
- Socket.IO for real-time feed, chat, and notification updates

## What Changed

- Removed browser `localStorage` as the app data source
- Added secure backend auth with hashed passwords and HTTP-only cookies
- Replaced base64 media persistence with cloud URLs
- Added Mongo-backed collections for users, posts, stories, chats, and notifications
- Added live updates for:
  - feed changes
  - story changes
  - chat updates
  - notification updates

## Backend Data Model

- `users`: username, email, displayName, bio, avatarUrl, passwordHash
- `posts`: author, caption, mediaUrl, mediaType, likes, comments, savedBy
- `stories`: author, mediaUrl, mediaType, expiresAt
- `chats`: participants, messages
- `notifications`: recipient, actor, type, text, read, meta

Stories expire automatically with a Mongo TTL index on `expiresAt`.

## API Surface

- `POST /api/auth/signup`
- `POST /api/auth/login`
- `GET /api/auth/session`
- `POST /api/auth/logout`
- `GET /api/users/search?q=...`
- `GET /api/users/:username`
- `PATCH /api/users/me`
- `GET /api/posts`
- `POST /api/posts`
- `POST /api/posts/:postId/like`
- `POST /api/posts/:postId/save`
- `POST /api/posts/:postId/comments`
- `DELETE /api/posts/:postId`
- `GET /api/stories`
- `POST /api/stories`
- `DELETE /api/stories/:storyId`
- `GET /api/chats`
- `POST /api/chats`
- `GET /api/chats/:chatId`
- `POST /api/chats/:chatId/messages`
- `GET /api/notifications`
- `POST /api/notifications/read`

## Environment

Backend secrets live in `backend/.env.example`. Copy it to `backend/.env` and fill in:

- `MONGODB_URI`
- `JWT_SECRET`
- `FRONTEND_ORIGINS`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`

Frontend runtime config is public, so it lives in `config.js`. For production, use `config.example.js` as the template and point it to your deployed backend URL.

## Local Setup

1. Install backend dependencies:
   - `cd backend`
   - `npm install`
2. Create `backend/.env` from `.env.example`
3. Update `config.js` if your backend is not running on `http://localhost:4000`
4. Start the backend:
   - `npm run dev`
5. Serve the frontend folder with any static server from this folder:
   - `npx serve . -l 3000`
   - or VS Code Live Server

Important: open the frontend over `http://localhost`, not `file://`, so cookies and API requests work correctly.

## Deployment

### Frontend: Vercel or Netlify

- Deploy the contents of this `Social media` folder as a static site
- Keep `config.js` pointed at your production backend URL before deploying
- `vercel.json` and `netlify.toml` are included for convenience

### Backend: Render / Railway / Any Node host

- Deploy the `backend/` folder as a Node service
- Add every variable from `backend/.env.example`
- Provision a MongoDB Atlas database
- Provision a Cloudinary account for uploads
- Set `FRONTEND_ORIGINS` to your frontend production URL

Render users can start from `backend/render.yaml`.

## Public URLs

These still need to be filled in after you deploy with your own cloud credentials:

- Frontend URL: `YOUR_FRONTEND_URL`
- Backend URL: `YOUR_BACKEND_URL`

## Notes

- `script.js` now talks to the backend through `fetch(..., { credentials: "include" })`
- Real-time updates come from the Socket.IO client loaded in each HTML page
- The UI structure was preserved; the main visible auth change is the added email field on signup and username/email support on login
