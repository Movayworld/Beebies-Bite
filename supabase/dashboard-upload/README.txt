BEEBIES BITES — DASHBOARD EDGE FUNCTION UPLOADS

Open Supabase Dashboard > project wxwdyojedjkcpselsblz > Edge Functions > Deploy a new function > Via Editor. For each ZIP, drag it into the editor, use the function name matching the ZIP filename (without .zip), check the JWT setting in the project README/DEPLOY.md, and click Deploy function.

Upload each ZIP separately. Function names are the ZIP names. Shared notification code is included inside each package that needs it.

JWT verification should be OFF for: create-order, create-reservation, init-paystack, verify-paystack, paystack-webhook. Keep it ON for all other functions.

After deploying, configure Edge Function secrets in Dashboard > Edge Functions > Secrets. Required: INTEGRATION_ENCRYPTION_KEY (32-byte base64 value). Payment requires PAYSTACK_SECRET_KEY and APP_SITE_URL.
