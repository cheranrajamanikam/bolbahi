# Bolbahi Deployment Guide (DEPLOY.md)

Bolbahi is packaged as a single deployable container that serves the Express backend API and the built React web application on one port (default `3000`).

## Option 1: One-Click Deploy on Render (Recommended)

1. Sign in to your [Render Dashboard](https://dashboard.render.com).
2. Click **New +** > **Web Service**.
3. Connect your GitHub repository: `Bolbahi`.
4. Configure service settings:
   - **Environment:** `Docker` (or Node 22)
   - **Dockerfile Path:** `./Dockerfile`
   - **Plan:** Free or Starter
5. Add Environment Variables:
   - `NODE_ENV` = `production`
   - `PORT` = `3000`
   - `BOLBAHI_ACCESS_CODE` = `bolbahi2026` (or your chosen secure pin)
   - `DATA_DIR` = `/app/data`
   - `SARVAM_API_KEY` = *(Optional: your Sarvam AI speech key)*
   - `EXTRACTOR` = `rules`
6. Click **Create Web Service**.
7. Once deployed, verify health check at:
   `https://<your-render-app>.onrender.com/api/health`

---

## Option 2: Docker Compose (Local or VPS)

To run the complete stack locally or on any Linux server:

```bash
# Clone the repository
git clone https://github.com/<your-username>/Bolbahi.git
cd Bolbahi

# Copy example environment configuration
cp .env.example .env

# Start with Docker Compose
docker compose up --build -d
```

The app will be available at `http://localhost:3000`.

---

## Option 3: Direct Node 22 Execution

```bash
# Clean install
npm ci

# Build all monorepo packages
npm run build

# Start production server
npm start
```

Open `http://localhost:3000` in any web browser.
Access code: `bolbahi2026`.
