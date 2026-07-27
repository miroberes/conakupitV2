# Conakupit v2

Slovak shopping list PWA — "Čo nakúpiť" ("What to buy").

## Tech stack

- **Vite** + React 18
- **Firebase Auth** + **Realtime Database** (SDK v11)
- **styled-components** (single theme source in `src/theme.js`)
- **React Context + hooks** (no Redux)
- **vite-plugin-pwa** (installable, app shell cached offline)

## Setup

1. Copy `.env.example` to `.env` and fill in your Firebase config values:

   ```
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=...
   VITE_FIREBASE_DATABASE_URL=...
   VITE_FIREBASE_PROJECT_ID=...
   VITE_FIREBASE_STORAGE_BUCKET=...
   VITE_FIREBASE_MESSAGING_SENDER_ID=...
   VITE_FIREBASE_APP_ID=...
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Deploy database security rules (required before first use):

   ```bash
   firebase deploy --only database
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

### Create a backup

Exports the entire Realtime Database to a local JSON file:

```bash
firebase database:get / --project conakupit > conakupit_backup_$(date +%Y%m%d_%H%M%S).json
```

Requires Firebase CLI and an authenticated session (`firebase login`).

### Restore from a backup

> **Warning:** This replaces all existing data in the database with the contents of the backup file.

```bash
firebase database:set / conakupit_backup_YYYYMMDD_HHMMSS.json --project conakupit
```

To merge backup data into the existing database instead of replacing it:

```bash
firebase database:update / conakupit_backup_YYYYMMDD_HHMMSS.json --project conakupit
```

## Project structure

```
src/
├── firebase.js              Firebase SDK init
├── theme.js                 Design tokens (single source of truth)
├── contexts/
│   ├── AuthContext.jsx      Firebase Auth — login, signup, logout, password reset
│   └── ListsContext.jsx     Realtime DB — lists, items, sharing (onValue listeners)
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
└── configuration/           Feature flags (mockMode, autologin)
```
