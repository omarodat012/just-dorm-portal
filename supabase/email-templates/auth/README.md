# Helen House Auth email templates

Enable [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) using your Resend credentials and a verified sender address. In the Supabase Dashboard, open **Authentication → Emails**, select the matching template, paste the bilingual subject exactly as shown, and paste the full HTML file into **Body**. Save each template.

| Dashboard template | HTML file | Subject |
| --- | --- | --- |
| Confirm signup | [`confirm-signup.html`](confirm-signup.html) | Confirm Your Email • تأكيد البريد الإلكتروني |
| Reset password | [`reset-password.html`](reset-password.html) | Reset Your Password • إعادة تعيين كلمة المرور |
| Change email address | [`change-email.html`](change-email.html) | Confirm Email Address Change • تأكيد تغيير البريد الإلكتروني |

The buttons use Supabase’s `{{ .ConfirmationURL }}` to preserve the Auth verification and recovery flows. `{{ .Email }}` identifies the account and `{{ .SiteURL }}` is the link back to the portal. With secure email change enabled, Supabase sends confirmation messages to both the current and new addresses. Enable **Confirm email** in the email Auth provider to send confirmations on signup. [Supabase Auth email template reference](https://supabase.com/docs/guides/auth/auth-email-templates)

Open [the seven-template preview gallery](../preview-all.html) locally. From the repository root, regenerate the Auth HTML and previews after editing their source:

```sh
npx deno run --allow-write=supabase/email-templates,supabase/functions/notify-maintenance-order/email-preview.html supabase/email-templates/generate.ts
```
