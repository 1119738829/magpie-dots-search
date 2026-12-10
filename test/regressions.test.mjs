import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { DotsSearch } from "../index.mjs";
import { dotsSearch } from "../src/dots.mjs";
import { dotsNote } from "../src/note.mjs";
import { dotsCollect } from "../src/collect.mjs";

test("xhs_dots_search.execute reaches dotsSearch and honors abort", async () => {
  const originalLaunch = puppeteer.launch;
  let launches = 0;
  puppeteer.launch = async () => {
    launches += 1;
    throw new Error("sentinel launch");
  };
  try {
    const hooks = await DotsSearch({}, { chromePath: process.execPath });
    const controller = new AbortController();
    controller.abort();
    let message = "";
    try {
      await hooks.tool.xhs_dots_search.execute({ query: "示例" }, { abort: controller.signal });
    } catch (error) {
      message = error.message;
    }
    assert.equal(launches, 0);
    assert.match(message, /已取消/);
  } finally {
    puppeteer.launch = originalLaunch;
  }
});

test("dotsSearch and dotsNote skip Chrome launch when already aborted", async () => {
  const originalLaunch = puppeteer.launch;
  let launches = 0;
  puppeteer.launch = async () => {
    launches += 1;
    throw new Error("sentinel launch");
  };
  const controller = new AbortController();
  controller.abort();
  const messages = [];
  try {
    for (const call of [
      () => dotsSearch({ query: "示例", signal: controller.signal, options: { chromePath: process.execPath } }),
      () => dotsNote({ noteId: "abc123", signal: controller.signal, options: { chromePath: process.execPath } }),
    ]) {
      try {
        await call();
      } catch (error) {
        messages.push(error.message);
      }
    }
    assert.equal(launches, 0);
    assert.equal(messages.length, 2);
    assert.ok(messages.every((message) => message.includes("已取消")));
  } finally {
    puppeteer.launch = originalLaunch;
  }
});

test("dotsCollect keeps output inside the data directory and rejects directory links", async () => {
  const tmp = mkdtempSync(path.join(tmpdir(), "dots-output-"));
  const profile = path.join(tmp, "profile");
  const dataRoot = path.join(tmp, "output");
  mkdirSync(dataRoot, { recursive: true });

  const absoluteOutside = path.join(tmp, "outside-absolute", "evil.json");
  const absoluteResult = await dotsCollect({
    noteUrls: ["not a note url"],
    timeoutMs: 5_000,
    outputPath: absoluteOutside,
    options: { profileDir: profile },
  });
  assert.ok(absoluteResult.output_path.startsWith(dataRoot + path.sep));
  assert.equal(existsSync(absoluteOutside), false);

  await new Promise((resolve) => setTimeout(resolve, 5));
  const dotdotOutside = path.join(dataRoot, "..", "escape.json");
  const dotdotResult = await dotsCollect({
    noteUrls: ["not a note url"],
    timeoutMs: 5_000,
    outputPath: dotdotOutside,
    options: { profileDir: profile },
  });
  assert.ok(dotdotResult.output_path.startsWith(dataRoot + path.sep));
  assert.equal(existsSync(dotdotOutside), false);

  const outsideDir = path.join(tmp, "outside");
  mkdirSync(outsideDir, { recursive: true });
  const link = path.join(dataRoot, "link");
  symlinkSync(outsideDir, link, process.platform === "win32" ? "junction" : "dir");
  let message = "";
  try {
    await dotsCollect({
      noteUrls: ["not a note url"],
      timeoutMs: 5_000,
      outputPath: path.join(link, "new.json"),
      options: { profileDir: profile },
    });
  } catch (error) {
    message = error.message;
  }
  assert.match(message, /数据目录/);
  assert.equal(existsSync(path.join(outsideDir, "new.json")), false);
});

test("dotsCollect refuses to overwrite an existing output file", async () => {
  const tmp = mkdtempSync(path.join(tmpdir(), "dots-overwrite-"));
  const profile = path.join(tmp, "profile");
  const dataRoot = path.join(tmp, "output");
  mkdirSync(dataRoot, { recursive: true });
  const target = path.join(dataRoot, "existing.json");
  writeFileSync(target, "keep", "utf8");

  let message = "";
  try {
    await dotsCollect({
      noteUrls: ["not a note url"],
      timeoutMs: 5_000,
      outputPath: target,
      options: { profileDir: profile },
    });
  } catch (error) {
    message = error.message;
  }
  assert.match(message, /不覆盖/);
  assert.equal(readFileSync(target, "utf8"), "keep");
});
