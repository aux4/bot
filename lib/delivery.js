import { createHash } from "node:crypto";
import { senderProfile } from "./sender.js";

// IDs in agent context are scoped to this installation. Never use a profile
// label for authorization or expose a phone number as a fallback name.
export function deliveryContext(channel, botId, event) {
  const sender = senderProfile(event.sender);
  if (!sender.id && event.userId) {
    sender.id = createHash("sha256").update(JSON.stringify([channel, botId, event.userId])).digest("hex");
    sender.displayName ||= "Participant " + sender.id.slice(0, 10);
  }
  const { messageId, replyTo, reaction } = event;
  return { sender, messageId, replyTo, reaction };
}

// Only extract generated data. Targets and local paths are never model inputs.
export function parseReply(markdown, bot, event) {
  let text = markdown;
  const files = [];
  let reaction;
  if (bot.allowReactions && event.messageId && !event.reaction) {
    text = text.replace(/^\[(react|unreact):(like|love|laugh|wow|sad|angry|eyes|done)\][ \t]*(?:\r?\n|$)/,
      (_, op, emoji) => {
        reaction = { action: op === "react" ? "add" : "remove", emoji };
        return "";
      });
  }
  if (bot.allowFileReplies) {
    let total = 0;
    const names = new Set();
    text = text.replace(/^```file:([a-zA-Z0-9][a-zA-Z0-9_.-]{0,94}\.[a-zA-Z0-9]{1,12})\r?\n([\s\S]*?)^```[ \t]*\r?$/gm,
      (block, name, content) => {
        if (!content.trim() || content.includes("\0") || names.has(name) || files.length >= 5 ||
            total + Buffer.byteLength(content) > 1048576) return block;
        total += Buffer.byteLength(content);
        names.add(name);
        files.push({ name, content });
        return "";
      });
  }
  return { text: reaction || files.length ? text.trim() : text, files, reaction };
}

// Keep provider work out of the model loop. A failed status update must
// never abort delivery or turn an inbound reaction into another reaction.
export async function statusReaction(plugin, channel, event, bot, action, emoji) {
  if (bot.progressReactions !== true || !bot.allowReactions || !event.messageId || event.reaction) return;
  try {
    await plugin(channel, "send", {
      chatId: event.chatId, threadId: event.threadId, event, bot, text: "",
      formatted: { reaction: { action, emoji } }
    }, { timeoutMs: 5000 });
  } catch {
    process.stderr.write("[bot worker] status reaction unavailable\n");
  }
}
