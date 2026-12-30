import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const { outputText } = ts.transpileModule(readFileSync("lib/call-duration.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const sandbox = { exports: {} };
vm.runInNewContext(outputText, sandbox);
const { parseLatestCallDuration: parse } = sandbox.exports;

const log = (...rows) => ["Call Recordings >", "Call Log Clear", ...rows.flatMap((row) => ["Incoming Call", row])].join("\n");

test("reads the top call only", () => {
  assert.equal(parse(log("¥ [0] 3:23 PM (23s) December 29", "($3 3:21 PM (35s) December 29")), 23);
  assert.equal(parse(log("4 3:21 PM (4min 3s) December 24", "3:15PM (1min 1s) December 24")), 243);
  assert.equal(parse(log("Z 5:49 PM (0s) December 27", "5:47 PM (1min 9s) December 27")), 0);
});

test("never guesses, or moves on to the next call, when the top one is misread", () => {
  for (const row of [
    "¥ 2:22 PM (235) December 29",
    "547 PM Amin 9s) December 27",
    "3:12 PM (1min 565) December 24",
    "3:15 PM (Imin 1s) December 24",
    "3:06 PM (1Tmin 1s) December 24",
    "3:06 PM December 24",
    "garbled",
  ]) {
    assert.equal(parse(log(row, "3:21 PM (35s) December 29")), null, row);
  }
});

test("reads an iPhone's call details", () => {
  const iphone = (duration) => `(Details Voicemails\nOutgoing Call Today - 2:09 PM\n${duration}\nCall History >\nW Contact Photo & Poster >`;
  assert.equal(parse(iphone("39 seconds")), 39);
  assert.equal(parse(iphone("1 minute")), 60);
  assert.equal(parse(iphone("12 minutes, 5 seconds")), 725);
  assert.equal(parse("Today\n2:09 PM Outgoing Call\n39 seconds\n1:15 PM Incoming Call\n2 minutes"), 39);
  assert.equal(parse("Today\n2:09 PM Missed Call\n1:15 PM Incoming Call\n2 minutes"), null);
  assert.equal(parse(iphone("3g seconds")), null);
});

test("reads the latest call on WhatsApp, which lists the oldest first", () => {
  const whatsapp = (...calls) => ["Papa Jan", "+92 331 0000000", "Message Voice Video Info", "Yesterday", ...calls].join("\n");
  const first = "LU Outgoing voice call 38s\n8:48 PM 148 kB";
  assert.equal(parse(whatsapp(first)), 38);
  assert.equal(parse(whatsapp("Outgoing voice call 3 min, 17 secs\n12:40PM 850 KB")), 197);
  assert.equal(parse(whatsapp(first, "2 Outgoing voice call 1m 36s\n8:52 PM 341 kB")), 96);
  assert.equal(parse(whatsapp("Incoming video call 1m 36s\n12:05 PM 341 kB", "Outgoing voice call 38s\n11:48 AM 148 kB")), 96);
  assert.equal(parse(whatsapp(first, "Outgoing voice call Tm 36s\n8:52 PM 341 kB")), null);
  assert.equal(parse(whatsapp(first, "Outgoing voice call\n8:52 PM")), null);
  assert.equal(parse(whatsapp(first, "0utgo1ng vo1ce ca11 1m 36s\n8:52 PM 341 kB")), null);
  assert.equal(parse(whatsapp(first, "Today\nOutgoing voice call 1m 36s\n9:10 AM 341 kB")), null);
});

test("reads other ways of writing a duration", () => {
  assert.equal(parse("Outgoing call\n2 min 15 sec"), 135);
  assert.equal(parse("Outgoing call\n1h 2m 3s"), 3723);
  assert.equal(parse("10:05 AM, 5 mins"), 300);
});

test("gives up on text without a call", () => {
  assert.equal(parse(""), null);
  assert.equal(parse("Settings\nBattery 80"), null);
});
