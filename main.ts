import { TELEGRAM_API, WEBHOOK_SECRET } from "./config.ts";
import { handleUpdate } from "./handlers.ts";
import {
  sendRemindersForHour,
  sendTaskRefreshNotifications,
} from "./reminders.ts";
import { timingSafeEqualString } from "./utils.ts";

// Header Telegram adds to every webhook delivery when the webhook was registered
// with a secret_token. Verifying it is what makes /webhook authenticated.
const TELEGRAM_SECRET_HEADER = "x-telegram-bot-api-secret-token";

// Verify that a request carries the configured webhook secret.
// Returns false when no secret is configured at all, so a misconfigured
// deployment fails closed instead of silently accepting forged updates.
function isAuthenticatedRequest(request: Request): boolean {
  if (!WEBHOOK_SECRET) {
    return false;
  }

  const provided = request.headers.get(TELEGRAM_SECRET_HEADER);
  if (!provided) {
    return false;
  }

  return timingSafeEqualString(provided, WEBHOOK_SECRET);
}

// Hourly reminder cron job - checks every hour for users who want reminders at that time
// @ts-ignore - Deno global is available in Deno runtime
Deno.cron("Hourly Contributor Task Reminder Check", "0 * * * *", async () => {
  const currentHour = new Date().getUTCHours();
  await sendRemindersForHour(currentHour);
});

// Task refresh notification cron job - sends notification to opted-in users at midnight UTC
// @ts-ignore - Deno global is available in Deno runtime
Deno.cron("Daily Task Refresh Notification", "0 0 * * *", async () => {
  await sendTaskRefreshNotifications();
});

// HTTP handler for Deno Deploy
async function handler(request: Request): Promise<Response> {
  const url = new URL(request.url);

  // Health check endpoint
  if (url.pathname === "/health") {
    return new Response("OK", { status: 200 });
  }

  // Webhook endpoint for Telegram
  if (url.pathname === "/webhook" && request.method === "POST") {
    // Reject anything that cannot prove it came from Telegram. Without this an
    // arbitrary POST could impersonate any chat id and drive every command
    // handler (setting reminders or userkeys for other users' chats).
    if (!isAuthenticatedRequest(request)) {
      return new Response("Unauthorized", { status: 401 });
    }

    try {
      const update = await request.json();
      await handleUpdate(update);
      return new Response("OK", { status: 200 });
    } catch (error) {
      // Acknowledge the delivery even when processing failed. Telegram retries a
      // webhook delivery on any non-2xx response, so returning 500 here would put
      // a permanently unprocessable update (for example a chat that has blocked
      // the bot, which sendMessage now reports as an error instead of silently
      // resolving) into an endless redelivery loop. The failure is recorded in the
      // logs instead, which is where a permanent failure has to be dealt with.
      console.error("Webhook error:", error);
      return new Response("OK", { status: 200 });
    }
  }

  // Set webhook endpoint (for initial setup)
  if (url.pathname === "/set-webhook" && request.method === "GET") {
    // This endpoint reconfigures the bot's webhook through the Telegram API, so
    // it must be authenticated too: leaving it open would let anyone re-point or
    // silently re-register the webhook (dropping the secret token).
    if (!isAuthenticatedRequest(request)) {
      return new Response("Unauthorized", { status: 401 });
    }

    const webhookUrl = `${url.origin}/webhook`;
    try {
      const response = await fetch(`${TELEGRAM_API}/setWebhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // secret_token makes Telegram send X-Telegram-Bot-Api-Secret-Token on
        // every delivery, which is what isAuthenticatedRequest checks above.
        body: JSON.stringify({
          url: webhookUrl,
          secret_token: WEBHOOK_SECRET,
        }),
      });
      const result = await response.json();
      return new Response(JSON.stringify(result), {
        headers: { "Content-Type": "application/json" },
      });
    } catch (error) {
      return new Response(
        JSON.stringify({
          error: error instanceof Error ? error.message : "Unknown error",
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" },
        },
      );
    }
  }

  return new Response("Not Found", { status: 404 });
}

// Export the handler for Deno Deploy
export default { fetch: handler };
