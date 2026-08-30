import { TELEGRAM_API } from "./config.ts";

// Outbound Telegram calls need an explicit deadline, otherwise a stalled
// connection keeps a webhook or cron invocation alive until the platform kills
// it, and in the cron loops one hung user blocks every remaining user.
const TELEGRAM_API_TIMEOUT_MS = 10_000;

// Telegram answers with HTTP 200 and {"ok": false, "error_code": ...} for
// application-level failures (403 blocked by user, 400 chat not found, 429 rate
// limited). Callers - notably the reminder loops, which unsubscribe users on
// error_code 403/400 - can only react if we surface that as a thrown error
// carrying the code, so parse the envelope instead of returning it silently.
interface TelegramApiError extends Error {
  error_code?: number;
  retry_after?: number;
}

async function callTelegramApi(
  method: string,
  body: Record<string, unknown>,
): Promise<any> {
  const response = await fetch(`${TELEGRAM_API}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TELEGRAM_API_TIMEOUT_MS),
  });

  const result = await response.json();

  if (!result.ok) {
    const error: TelegramApiError = new Error(
      `Telegram ${method} failed: ${result.error_code} ${result.description}`,
    );
    error.error_code = result.error_code;
    // retry_after tells us how long Telegram wants us to back off on a 429.
    error.retry_after = result.parameters?.retry_after;
    throw error;
  }

  return result;
}

// Telegram API helper functions
export async function sendMessage(
  chatId: number,
  text: string,
  parseMode = "HTML",
  replyToMessageId?: number,
  replyMarkup?: any,
) {
  const body: any = {
    chat_id: chatId,
    text: text,
    parse_mode: parseMode,
  };

  if (replyToMessageId) {
    body.reply_to_message_id = replyToMessageId;
  }

  if (replyMarkup) {
    body.reply_markup = replyMarkup;
  }

  return await callTelegramApi("sendMessage", body);
}

export async function sendChatAction(chatId: number, action: string) {
  // A failed typing indicator must never abort the command being handled, so
  // this one swallows the error deliberately (it is purely cosmetic).
  try {
    await callTelegramApi("sendChatAction", {
      chat_id: chatId,
      action: action,
    });
  } catch (error) {
    console.error(`Failed to send chat action "${action}":`, error);
  }
}

export async function sendPhoto(
  chatId: number,
  photoUrl: string,
  caption: string,
  parseMode = "HTML",
  replyToMessageId?: number,
  replyMarkup?: any,
) {
  const body: any = {
    chat_id: chatId,
    photo: photoUrl,
    caption: caption,
    parse_mode: parseMode,
  };

  if (replyToMessageId) {
    body.reply_to_message_id = replyToMessageId;
  }

  if (replyMarkup) {
    body.reply_markup = replyMarkup;
  }

  return await callTelegramApi("sendPhoto", body);
}
