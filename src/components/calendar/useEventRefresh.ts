"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { readRefreshStream, RefreshStreamError } from "@/lib/refresh-stream";
import type { CacheFile } from "@/lib/types";

type RefreshOutcome = "idle" | "progress" | "success" | "error" | "cancelled";

const WAIT_LIMIT_MS = 180_000;
const CANCELLED_MESSAGE = "已停止等待，后台可能仍在更新；当前清单和筛选已保留，可稍后刷新页面查看。";

export function useEventRefresh(initialCache: CacheFile) {
  const [cache, setCache] = useState(initialCache);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [outcome, setOutcome] = useState<RefreshOutcome>("idle");
  const busyRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      timerRef.current = null;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    const controller = new AbortController();
    controllerRef.current = controller;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, WAIT_LIMIT_MS);
    timerRef.current = timer;
    setBusy(true);
    setOutcome("progress");
    setStatus("正在全网搜索");

    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/api/refresh`, { method: "POST", signal: controller.signal });
      if (controller.signal.aborted) throw new Error("Refresh wait aborted");
      if (!response.ok) {
        if (mountedRef.current) {
          setStatus(response.status === 409
            ? "已有更新正在进行；当前清单和筛选已保留，可稍后刷新页面查看。"
            : `服务器未接受更新请求（HTTP ${response.status}）；当前清单和筛选已保留，请稍后重试。`);
          setOutcome("error");
        }
        return;
      }
      if (!response.body) throw new RefreshStreamError("更新响应没有包含赛事数据，当前赛事清单仍保留，请稍后重试。");
      const updated = await readRefreshStream(response.body, message => {
        if (mountedRef.current && !controller.signal.aborted) setStatus(message);
      }, controller.signal);
      if (controller.signal.aborted) throw new Error("Refresh wait aborted");
      if (!mountedRef.current) return;
      const attempted = updated.report.filter(({ error }) => error !== "CONNPASS_API_KEY_MISSING" && error !== "CONNPASS_SYNC_PENDING");
      const waiting = attempted.length === updated.report.length ? ""
        : updated.report.some(row => row.error === "CONNPASS_API_KEY_MISSING") ? "connpass 正在等待授权。" : "connpass 正在等待首次同步。";
      if (waiting && !attempted.length) {
        throw new RefreshStreamError(`${waiting}旧清单和筛选已保留，详情请查看下方赛事来源。`);
      }
      const failedSources = attempted.filter(report => report.error !== undefined).length;
      if (attempted.length > 0 && failedSources === attempted.length) {
        throw new RefreshStreamError("本次更新的来源全部失败，旧清单和筛选已保留，请稍后重试。");
      }
      setCache(updated);
      setStatus(failedSources
        ? `清单已更新，但有 ${failedSources} 个来源更新失败；可稍后重试。`
        : `赛事清单已更新。${waiting}`);
      setOutcome("success");
    } catch (error) {
      if (!mountedRef.current) return;
      if (controller.signal.aborted) {
        setStatus(timedOut
          ? "等待更新已超过 3 分钟，已停止等待，后台可能仍在更新；当前清单和筛选已保留，可稍后刷新页面查看。"
          : CANCELLED_MESSAGE);
        setOutcome(timedOut ? "error" : "cancelled");
      } else {
        setStatus(error instanceof RefreshStreamError
          ? error.message
          : "更新连接未能完成，当前清单和筛选已保留，请检查网络或稍后重试。");
        setOutcome("error");
      }
    } finally {
      clearTimeout(timer);
      if (timerRef.current === timer) timerRef.current = null;
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        busyRef.current = false;
        if (mountedRef.current) setBusy(false);
      }
    }
  }, []);

  const cancel = useCallback(() => {
    controllerRef.current?.abort();
  }, []);

  return { cache, busy, status, outcome, refresh, cancel };
}

export function refreshMessage(status: string, outcome: RefreshOutcome) {
  if (outcome === "progress") return "Checking event sources…";
  if (outcome === "success") {
    const failures = status.match(/(\d+) 个来源更新失败/);
    if (failures) return "Updated with " + failures[1] + " unavailable source(s). Try again later.";
    return status.includes("connpass") ? "Events updated. connpass is still pending." : "Events updated.";
  }
  if (outcome === "cancelled") return "Stopped waiting. The update may continue. Your filters and results are saved on this page.";
  const reason = status.includes("已有更新") ? "An update is already in progress." :
    status.includes("3 分钟") ? "Stopped waiting after three minutes. The update may continue." :
    status.includes("全部失败") ? "No event sources responded successfully." :
    status.includes("HTTP") ? "The server declined the update." : "The refresh did not finish. Check your connection.";
  return reason + " Your results and filters are unchanged. Try again later.";
}
