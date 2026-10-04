# NEXOGRAM

Private social app deployment for Railway. Application source is stored in nexogram-source.tar.gz and built by the root Dockerfile.

Enable Firebase Email/Password sign-in and authorize the Railway app domain. Set VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID, FIREBASE_API_KEY (same value as the web API key), and DATABASE_URL (Railway Postgres reference) on the NEXOGRAM service.

Firebase web app identifiers are public. Never put a service-account private key in the browser build. The server validates Firebase ID tokens before creating NEXOGRAM sessions.
