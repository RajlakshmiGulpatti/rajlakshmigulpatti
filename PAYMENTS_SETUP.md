# Rajlakshmi Gulpatti payment and notifications

## Local demo without PAN

Local simulation is off by default. To intentionally test it during development, set `LOCAL_DEMO_PAYMENTS=true` in `.env` and restart. It queues DEMO emails and never moves real money. The demo is unavailable in production.

To use Razorpay Test Mode during local development, set `RAZORPAY_ALLOW_TEST=true` and configure Razorpay test credentials as described below.

## Local test

1. Stop the app. Run `supabase/10_gateway_notifications.sql` after migrations 03–09.
2. Create a Razorpay account and obtain its Test Mode credentials. Add these to the existing project `.env`:

   ```dotenv
   RAZORPAY_MODE=test
   RAZORPAY_KEY_ID=rzp_test_your_key_id
   RAZORPAY_KEY_SECRET=your_test_key_secret
   ```

3. Restart with `npm run dev`. Choose online payment and continue to Razorpay Checkout. Use the test checkout to simulate a successful payment.
4. The API checks captured payments with Razorpay. Once captured, the order moves from Awaiting payment to Placed. Resend queues one paid email per recipient. Test emails are labelled TEST.

Test Mode moves no real money. The local API must be running for background checks and notifications. Existing direct-UPI orders are not converted into gateway payments.

## Live payments

Live Razorpay requires account activation and live credentials. Standard transaction fees and GST may apply. Enable live mode only after accepting your account's pricing. The application needs a production host and a continuously running worker for this polling implementation. Configure payment capture in the Razorpay account and test the complete live flow before accepting customer orders. Unpaid orders reserve stock until cancelled.

## Automatic WhatsApp

WhatsApp Business app alone cannot send these messages automatically. Meta WhatsApp Business Platform access and approved utility templates are needed. Message charges may apply. No WhatsApp messages are sent in Razorpay Test Mode.

For an explicitly enabled live setup, provide the following values in `.env` and save the owner's WhatsApp number in Shop settings.

```dotenv
WHATSAPP_ENABLED=true
WHATSAPP_ACCESS_TOKEN=your_platform_token
WHATSAPP_PHONE_NUMBER_ID=your_business_phone_number_id
WHATSAPP_API_VERSION=your_supported_version
WHATSAPP_CUSTOMER_TEMPLATE=your_approved_customer_template
WHATSAPP_OWNER_TEMPLATE=your_approved_owner_template
WHATSAPP_TEMPLATE_LANGUAGE=en_US
```

The code expects body-only templates with positional text parameters:

- Customer: {{1}} customer name, {{2}} shop name, {{3}} order ID, {{4}} total.
- Owner: {{1}} customer name, {{2}} order ID, {{3}} total, {{4}} phone, {{5}} address or Pickup, {{6}} shop name.

Customers must opt in at checkout. Messages are queued only after payment is marked paid. For cash, the owner marks cash received. Email setup remains in EMAIL_SETUP.md. Test your approved templates and delivery in Meta's dashboard before using live messaging.
