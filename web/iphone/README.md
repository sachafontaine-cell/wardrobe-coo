# Wardrobe COO, iPhone edition

A separate copy of the web app for someone else's iPhone, at `/wardrobe-coo/iphone/`.

- **Its own closet:** storage names start with `wardrobe-coo-iphone`, and backups from the main app are refused.
- **Blank start:** nothing about the owner is in the code. City, sizes, colors and the Gemini key are entered in the app and stay on the phone.
- **Magazine:** built on the phone with the owner's key, once Profile has style icons. It never reads the main app's nightly issue.
- **Home Screen only on iPhone:** opened in Safari, it shows how to add it (`src/install.tsx`), because iOS keeps the two storages apart.

Changes in `web/src` don't reach this copy, and changes here don't reach the main app.
Build, from `web/`: `npm run build && npx vite build -c iphone/vite.config.ts`. Tests run with `npm test`.
