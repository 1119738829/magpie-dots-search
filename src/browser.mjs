import path from "node:path";
import puppeteer from "puppeteer-core";
import { configBool, configString, firstExisting, pluginRoot } from "./core.mjs";

let queue = Promise.resolve();

export function profileDir(options = {}) {
  const configured = configString(options, "profileDir", "DOTS_PROFILE_DIR");
  if (configured) return path.resolve(configured);
  return path.resolve(pluginRoot, "profile");
}

function chromePath(options = {}) {
  const configured = configString(options, "chromePath", "DOTS_CHROME_PATH");
  return firstExisting([
    configured,
    process.env.DOTS_CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  ]);
}

async function launchAndRun(options, callback) {
  const executablePath = chromePath(options);
  if (!executablePath) throw new Error("未找到 Chrome；请在插件选项里设置 chromePath");
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: configBool(options, "headless", "DOTS_HEADLESS", true),
      executablePath,
      userDataDir: profileDir(options),
      defaultViewport: { width: 1366, height: 900, deviceScaleFactor: 1 },
      args: [
        "--disable-blink-features=AutomationControlled",
        "--lang=zh-CN",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-dev-shm-usage",
      ],
    });
  } catch (error) {
    if (/user data directory|profile|in use|lock/i.test(String(error?.message ?? error))) {
      throw new Error(`Chrome 启动失败：登录用的 profile 正被另一个 Chrome 窗口占用，请先关闭登录用的窗口再试。(${error?.message ?? error})`);
    }
    throw error;
  }
  try {
    return await callback(browser);
  } finally {
    await browser.close().catch(() => {});
  }
}

export async function withBrowser(options, callback) {
  const next = queue.then(() => {
    if (options?.signal?.aborted) throw new Error("点点请求已取消");
    return launchAndRun(options, callback);
  });
  queue = next.then(() => undefined, () => undefined);
  return next;
}

export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason instanceof Error ? signal.reason : new Error("点点请求已取消"));
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      cleanup();
      reject(signal.reason instanceof Error ? signal.reason : new Error("点点请求已取消"));
    };
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
