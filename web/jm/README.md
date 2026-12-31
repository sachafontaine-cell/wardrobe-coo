# Jean-Marie's Wardrobe

A separate copy of the Wardrobe COO web app, made for his iPhone, at `/wardrobe-coo/jm/`.

- **Shop comes first:** it ranks what to buy next (worn-out pieces, then gaps) and gives three well-made picks under his limit. Gemini can't see live prices or stock, so the app never shows a price or shop address from it. Each pick opens Google Shopping, which has both.
- **"Too worn" notes:** only for a piece that is clearly worn out. One a week for the first nine months from his first piece, then two, worst first. The others wait without a word (`src/wear.ts`).
- **Its own closet:** storage names start with `wardrobe-coo-jm`, and backups from the main app are refused.
- **Nothing personal in the code** beyond a first name. City, sizes, budget and the Gemini key are entered in the app and stay on the phone.
- **Setup link:** his own link carries his sizes and fit notes after the `#`, which browsers never send to the website, so the app opens already filled in (`src/starter.ts`). It fills only what is blank and marks guesses "to confirm". The real link and notes are private and stay out of this repository.
- **Home Screen on iPhone:** iOS keeps a Home Screen app's storage apart from Safari's. So the app opens in Safari, but asks to be added before he photographs clothes or pastes the key (`src/install.tsx`). On an iPhone the page has no manifest, so the icon opens the address with his notes.

Changes in `web/src` don't reach this copy, and changes here don't reach the main app.
Build, from `web/`: `npm run build && npx vite build -c jm/vite.config.ts`. Tests run with `npm test`.
