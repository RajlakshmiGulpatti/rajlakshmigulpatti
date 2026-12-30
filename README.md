# Food Ordering App

## Continue your existing setup

If you already ran 01_setup.sql and 02_make_owner.sql, keep your existing project and .env. In Supabase SQL Editor run **supabase/03_commerce.sql** once before testing the new screens. This adds menu options, shop settings and the development order ledger.

In the project terminal run:

```powershell
npm install
npm run dev
```

Open http://localhost:5173 for the shop and http://localhost:5173/admin for the owner panel. Sign in with the same owner user you created earlier.

## Try an order

1. In the owner panel, add a category and a product. Set its price, stock and optional photo. Add variants or add-ons as extra prices if needed. Select Available and Published on menu, then save.
2. Open the shop page, select the product, add it to the cart and check out with pickup or delivery. This version uses cash.
3. In Orders, accept the order and move it through the available statuses. The dashboard checks for new orders every 15 seconds.
4. On the shop page, use Track order with the full order ID and phone number.

## Current scope

This is a local, single-shop development version. Orders are stored in a JSON ledger on the shop record, so a larger deployment should move to separate order and item tables. Product photos are resized and stored with the product for local testing. Menu and checkout have translations for the main controls; other text remains in English. Live hosting, online payments, coupons, reports and external notifications are not included yet.
