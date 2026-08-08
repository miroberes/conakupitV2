# Conakupit v2

Slovak shopping list PWA — "Čo nakúpiť" ("What to buy").

## Tech stack

- **Vite** + React 19
- **Firebase Auth** + **Firestore** (SDK v12)
- **styled-components** (single theme source in `src/theme.js`)
- **React Context + hooks** (no Redux)
- **vite-plugin-pwa** (installable, app shell cached offline)

## Setup

1. Create a `.env` file with your Firebase config values (from Firebase console → Project settings → Your apps):

   ```
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=...
   VITE_FIREBASE_PROJECT_ID=...
   VITE_FIREBASE_STORAGE_BUCKET=...
   VITE_FIREBASE_MESSAGING_SENDER_ID=...
   VITE_FIREBASE_APP_ID=...
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Deploy Firestore security rules (required before first use):

   ```bash
   firebase deploy --only firestore
   ```

4. Start dev server:
   ```bash
   npm run dev
   ```

## Scripts

| Command           | Description                            |
| ----------------- | -------------------------------------- |
| `npm run dev`     | Start development server               |
| `npm run build`   | Build for production (output: `dist/`) |
| `npm run preview` | Preview production build locally       |
| `npm run lint`    | Run ESLint                             |

## Deployment

Push to `main` — GitHub Actions runs lint + build + deploys to Firebase Hosting automatically.

Manual deploy:

```bash
npm run build
firebase deploy --only hosting
```

## Database backup & restore

Firestore backups are managed exports/imports to a Cloud Storage bucket (not a single JSON file like Realtime Database). Requires the `gcloud` CLI and a GCS bucket on the `conakupit-v2` project.

### Create a backup

```bash
gcloud firestore export gs://[YOUR_BUCKET]/backups/$(date +%Y%m%d_%H%M%S) --project conakupit-v2
```

### Restore from a backup

> **Warning:** This overwrites existing documents with the same IDs as those in the backup.

```bash
gcloud firestore import gs://[YOUR_BUCKET]/backups/YYYYMMDD_HHMMSS --project conakupit-v2
```

## Project structure

```
src/
├── firebase.js              Firebase SDK init
├── theme.js                 Design tokens (single source of truth)
├── contexts/
│   ├── AuthContext.jsx      Firebase Auth — login, signup, logout, password reset
│   └── ListsContext.jsx     Firestore — lists, items, sharing (onSnapshot listeners)
├── pages/
│   ├── HomePage.jsx
│   ├── LoginPage.jsx
│   └── ListEditorPage.jsx
├── components/
│   ├── layout/              Layout, Header, Footer
│   ├── navigation/          NavigationItems, SideMenu, SideMenuToggle
│   ├── lists/               ListOfLists, ListOfItems, ListRow, ListItem
│   ├── modals/              DeleteModal, ListModal, ListEditorModal, ShareListModal
│   └── ui/                  Button, Input, IconButton, Spinner, Backdrop
└── configuration/           Feature flags (autologin, maintenanceMode)
```
