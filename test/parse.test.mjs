import test from "node:test";
import assert from "node:assert/strict";
import { appendSources, chunkUrl, cleanAnswer, compactSources, normalizeDotsQuery, noteUrl, parseNoteArgs, utf8Chunks } from "../src/parse.mjs";

test("compactSources deduplicates and builds note/web URLs", () => {
  const items = [
    { type: "note", entity_id: "6b0a8a030000000024031a43", title: "真题回忆", xsec_token: "abc+1=", image_url: "http://img/1.jpg" },
    { type: "note", entity_id: "6b0a8a030000000024031a43", title: "重复笔记", xsec_token: "abc+1=" },
    { type: "web", entity_id: "w1", title: "网页来源", link: "https://example.com/exam" },
  ];
  const got = compactSources(items, 10);
  assert.equal(got.length, 2);
  assert.equal(got[0].url, noteUrl("6b0a8a030000000024031a43", "abc+1="));
  assert.equal(got[1].url, "https://example.com/exam");
});

test("cleanAnswer replaces quote markers with numbered citations and appendSources adds links", () => {
  const sources = [
    { type: "note", id: "n1", title: "笔记1", url: "https://www.xiaohongshu.com/explore/n1", time: "2026-11-28T00:00:00Z" },
    { type: "web", id: "w1", title: "网页1", url: "https://example.com/1" },
  ];
  const raw = '考点汇总::dqa:quote:{"params":{"entity_id":"n1,w1"}}，请重点复习。';
  const cleaned = cleanAnswer(raw, sources);
  assert.equal(cleaned, "考点汇总 [1][2]，请重点复习。");
  const full = appendSources(cleaned, sources);
  assert.match(full, /### 引用来源/);
  assert.match(full, /1\. \[笔记1\]\(https:\/\/www\.xiaohongshu\.com\/explore\/n1\)（2026-11-28）/);
});

test("chunkUrl keeps index 0 clean and makes distinct URLs for mix deduplication", () => {
  const base = "https://www.xiaohongshu.com/ai_chat_tab?searchKeyWord=test&conversationId=1234";
  assert.equal(chunkUrl(base, 0), base);
  assert.equal(chunkUrl(base, 1), `${base}&dots_part=2`);
  assert.notEqual(chunkUrl(base, 1), chunkUrl(base, 2));
});

test("utf8Chunks respects byte budget and adds truncation notice when capped", () => {
  const longText = "第一段测试内容，包含中文字符与标点符号。\n".repeat(120);
  const chunks = utf8Chunks(longText, 1400, 3);
  assert.equal(chunks.length, 3);
  for (const chunk of chunks) {
    assert.ok(Buffer.byteLength(chunk, "utf8") <= 1400);
  }
  assert.match(chunks[2], /xhs_dots_search/);
});

test("parseNoteArgs accepts note_url with or without xsec_token", () => {
  const withToken = parseNoteArgs({
    note_url: "https://www.xiaohongshu.com/explore/6b0a8a030000000024031a43?xsec_source=pc_search&xsec_token=abc%2B1%3D#comments",
  });
  assert.equal(withToken.noteId, "6b0a8a030000000024031a43");
  assert.equal(withToken.xsecToken, "abc+1=");

  const withoutToken = parseNoteArgs({
    note_url: "https://www.xiaohongshu.com/explore/6b0a8a030000000024031a43",
  });
  assert.equal(withoutToken.noteId, "6b0a8a030000000024031a43");
  assert.equal(withoutToken.xsecToken, "");

  const blankId = parseNoteArgs({
    note_id: "  ",
    xsec_token: "",
    note_url: "https://www.xiaohongshu.com/discovery/item/6b0a8a030000000024031a43?xsec_token=tok123",
  });
  assert.equal(blankId.noteId, "6b0a8a030000000024031a43");
  assert.equal(blankId.xsecToken, "tok123");
});

test("normalizeDotsQuery strips site:xiaohongshu.com operator while keeping query text", () => {
  assert.equal(
    normalizeDotsQuery("site:xiaohongshu.com 海珠区卫生健康考试真题回忆"),
    "海珠区卫生健康考试真题回忆",
  );
  assert.equal(
    normalizeDotsQuery("site:xiaohongshu.com"),
    "site:xiaohongshu.com",
  );
});
