// Load environment variables (optional for local development)
let env: Record<string, string> = {};
try {
  const { load } = await import("https://deno.land/std@0.208.0/dotenv/mod.ts");
  env = await load();
} catch {
  // Ignore dotenv loading errors in production
  console.log("No .env file found, using environment variables");
}

// @ts-ignore - Deno global is available in Deno runtime
const token = env.BOT_TOKEN || Deno.env.get("BOT_TOKEN");

if (!token) {
  console.error("❌ BOT_TOKEN is not set in environment variables");
  throw new Error("BOT_TOKEN is required");
}

// Shared secret that Telegram echoes back in the X-Telegram-Bot-Api-Secret-Token
// header of every webhook delivery. It is the only thing that distinguishes a
// genuine Telegram update from an arbitrary POST by any host on the internet,
// so it is required rather than optional. We warn instead of throwing here so
// that /health stays available for debugging a misconfigured deployment; the
// /webhook and /set-webhook endpoints reject every request while it is unset.
// @ts-ignore - Deno global is available in Deno runtime
const webhookSecret = env.TELEGRAM_WEBHOOK_SECRET ||
  Deno.env.get("TELEGRAM_WEBHOOK_SECRET") || "";

if (!webhookSecret) {
  console.error(
    "❌ TELEGRAM_WEBHOOK_SECRET is not set - /webhook and /set-webhook will reject all requests",
  );
}

// API Configuration
export const TELEGRAM_API = `https://api.telegram.org/bot${token}`;
export const ETHOS_API_BASE = "https://api.ethos.network";
export const BOT_TOKEN = token;
export const WEBHOOK_SECRET = webhookSecret;
