# Jean-Marie's Wardrobe

A separate copy of the Wardrobe COO web app, made for his iPhone, at `/wardrobe-coo/jm/`.

- **Shop comes first:** it ranks what to buy next (worn-out pieces, then gaps) and gives three well-made picks under his limit. Gemini can't see live prices or stock, so the app never shows a price or shop address from it. Each pick opens Google Shopping, which has both.
- **"Too worn" notes:** only for clear damage in a photo, two a week at most, worst first (`src/wear.ts`).
- **Its own closet:** storage names start with `wardrobe-coo-jm`, and backups from the main app are refused.
- **Nothing personal in the code** beyond a first name. City, sizes, budget and the Gemini key are entered in the app and stay on the phone.
- **Starter notes:** Profile can read a pasted message with sizes and fit notes (`src/starter.ts`). It fills only what is blank, and marks guesses "to confirm". The real notes are private and stay out of this repository.
- **Home Screen only on iPhone:** opened in Safari, it shows how to add it (`src/install.tsx`), because iOS keeps the two storages apart.

Changes in `web/src` don't reach this copy, and changes here don't reach the main app.
Build, from `web/`: `npm run build && npx vite build -c jm/vite.config.ts`. Tests run with `npm test`.
