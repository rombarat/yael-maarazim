# Order emails through Google Apps Script

The site posts every new order to a Google Apps Script web app, which emails it from the Gmail account that deploys
the script. Nothing is sent until `ORDER_WEBHOOK_URL` is set in Vercel.

## The script (paste into script.google.com → New project → Code.gs)

```javascript
// Where order emails go. The email is sent from the Google account that deploys this script.
const TO = 'shohamyael@gmail.com';

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    MailApp.sendEmail({
      to: TO,
      subject: String(data.subject || 'הזמנה חדשה באתר').slice(0, 200),
      htmlBody: String(data.html || ''),
      name: String(data.name || 'האתר'),
    });
    return ContentService.createTextOutput('ok');
  } catch (err) {
    return ContentService.createTextOutput('error: ' + err);
  }
}

// Run once from the editor (Run ▶ testEmail) to approve Gmail access and see a sample email arrive.
function testEmail() {
  doPost({ postData: { contents: JSON.stringify({ subject: 'בדיקה: הזמנה חדשה', html: '<p dir="rtl">אם המייל הזה הגיע, ההתראות עובדות.</p>' }) } });
}
```

## Deploy

1. Run `testEmail` once and approve the permissions (Google shows "unverified app" for your own script: Advanced → Go to project).
2. Deploy → New deployment → type **Web app**. Execute as: **Me**. Who has access: **Anyone**. Deploy and copy the URL
   ending in `/exec`.
3. Vercel → project yael-maarazim → Settings → Environment Variables → `ORDER_WEBHOOK_URL` = that URL (Production),
   then Deployments → Redeploy the latest production deployment.

Editing the script later needs Deploy → Manage deployments → edit → New version, so the same URL keeps working.
A free Gmail account can send about 100 such emails a day.
