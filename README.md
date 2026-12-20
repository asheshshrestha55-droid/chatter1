<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/5fcb2d59-ba5f-45e6-a14e-283a286cac15

## Run Locally

1. Install Node.js 22.18 or later and run `npm ci`.
2. Create `.env.local` and set `DATABASE_URL` to a development PostgreSQL connection string. The database user needs permission to create tables. Set `ADMIN_PASSCODE` before exposing the app to others.
3. Run `npm run dev`. For a production build, run `npm run build` followed by `npm start`.

Server environment variables take priority over `.env.local`, which takes priority over `.env`. Keep credentials out of Git.
