# Order email setup

1. Run `supabase/06_order_emails.sql` in the Supabase SQL Editor after migrations 03–05.
2. Create a Resend account. Its free plan has a daily and monthly sending limit. For delivery to customers, verify a sending domain in Resend. The default `onboarding@resend.dev` sender only sends to the email on your Resend account.
3. Add these values to the project's existing `.env` file, using your own values:

   ```dotenv
   RESEND_API_KEY=your_resend_api_key
   ORDER_EMAIL_FROM=Rajlakshmi <orders@your-verified-domain.com>
   ```

4. Restart with `npm run dev`. In Admin → Shop settings, save the owner's notification email.
5. Place a test order with a customer email. Cash orders queue an email for both parties. UPI orders notify the owner as pending, then notify both parties when the owner marks the payment received.

The worker runs with the local API process and retries failed requests after 15 minutes. Check the terminal and Resend dashboard for delivery results. A queued email can be sent after configuration is completed. Never commit the `.env` file.

Razorpay is not connected. The existing UPI flow remains manual. Razorpay's standard live pricing may include a platform fee plus GST. WhatsApp and SMS are not included.
