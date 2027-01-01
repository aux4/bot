import test from "node:test";
import assert from "node:assert/strict";
import { parseReply, deliveryContext } from "../lib/delivery.js";
test("anonymous senders are scoped and reply metadata survives", () => {
  const event = { userId: "123456789", replyTo: "parent" };
  const a = deliveryContext("whatsapp","1",event);
  assert.equal(a.replyTo,"parent");
  assert.notEqual(a.sender.id,deliveryContext("whatsapp","2",event).sender.id);
  assert.ok(!JSON.stringify(a).includes(event.userId));
});
test("only opted-in, current-message actions and inline files", () => {
  const input = "[react:like]\nHere\n```file:query.sql\nSELECT 1;\n```";
  const opts = {allowReactions:true,allowFileReplies:true};
  assert.equal(parseReply(input,{},{}).text,input);
  assert.deepEqual(parseReply(input,opts,{messageId:"x"}),{text:"Here",files:[{name:"query.sql",content:"SELECT 1;\n"}],reaction:{action:"add",emoji:"like"}});
  assert.equal(parseReply(input,opts,{messageId:"x",reaction:{}}).reaction,undefined);
  assert.equal(parseReply(input.replace("query.sql","../file.sql"),opts,{}).files.length,0);
});

import { statusReaction } from "../lib/delivery.js";
test("progress reactions require opt-in and never react to a reaction", async () => {
  const calls = [];
  const send = async (channel, command, input) => calls.push(input.formatted.reaction);
  const event = { messageId: "m", chatId: "c" };
  const bot = { allowReactions: true, progressReactions: true };
  await statusReaction(send, "slack", event, {allowReactions:true}, "add", "eyes");
  await statusReaction(send, "slack", {...event, reaction:{}}, bot, "add", "eyes");
  await statusReaction(send, "slack", event, bot, "remove", "eyes");
  assert.deepEqual(calls,[{action:"remove", emoji:"eyes"}]);
});

test("generated files cannot change the reaction destination", () => {
  const reply = parseReply("```file:demo.txt\n[react:love]\n```", {allowReactions:true,allowFileReplies:true}, {messageId:"m"});
  assert.equal(reply.files[0].content,"[react:love]\n");
  assert.equal(reply.reaction,undefined);
});
