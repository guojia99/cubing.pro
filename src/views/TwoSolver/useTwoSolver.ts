"use client";
import { useEffect, useRef, useState } from "react";
import { KPattern } from "cubing/kpuzzle";
import { cube2x2x2 } from "cubing/puzzles";
import { hasDifficulty, type Difficulty } from "./engine/difficulty";
import { useI18n } from "@/contexts/I18nProvider";
import type { SearchOptions, SearchResult } from "./engine/types";
import { localizeEngineText } from "./solverMessages";

export function useTwoSolver() {
  const { locale } = useI18n();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SearchResult | null>(null);
  const worker = useRef<Worker | null>(null);
  const pending = useRef<{ id: number; resolve: (result: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> } | null>(null);
  const generation = useRef(0);
  const sequence = useRef(0);
  const mounted = useRef(true);

  function dispose(message = "任务已取消") {
    const p = pending.current;
    pending.current = null;
    if (p) { clearTimeout(p.timer); p.reject(new DOMException(message, "AbortError")); }
    worker.current?.terminate(); worker.current = null;
  }
  function cancel() {
    generation.current++;
    dispose();
    if (mounted.current) { setBusy(false); setProgress("已取消"); }
  }
  function begin() {
    generation.current++;
    // Keep the indexed library warm between completed searches and practice
    // samples. Only an in-flight task requires terminating its worker.
    if (pending.current) dispose();
    return generation.current;
  }
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; dispose(); };
  }, []);

  function request(type: "solve" | "validate" | "scramble" | "sample", scramble: string, options?: SearchOptions, difficulty?: Difficulty): Promise<unknown> {
    if (pending.current) throw new Error("已有搜索任务正在运行");
    if (!worker.current) {
      const instance = new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" });
      worker.current = instance;
      instance.onmessage = event => {
        const p = pending.current;
        if (!p || event.data.id !== p.id) return;
        if (event.data.type === "progress") { if (mounted.current) setProgress(event.data.text); return; }
        pending.current = null; clearTimeout(p.timer);
        if (event.data.type === "error") p.reject(new Error(event.data.error)); else p.resolve(event.data.result);
      };
      instance.onerror = event => {
        // A cancelled worker can report an aborted import after its replacement starts.
        if (worker.current !== instance) {
          event.preventDefault();
          return;
        }
        const p = pending.current;
        pending.current = null;
        worker.current?.terminate(); worker.current = null;
        if (p) { clearTimeout(p.timer); p.reject(new Error(event.message || "求解 Worker 加载失败")); }
      };
    }
    const id = ++sequence.current;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (pending.current?.id !== id) return;
        dispose("初始化或搜索超时，请重试或减少启用的方法");
        if (mounted.current) setError("初始化或搜索超时，请重试或减少启用的方法");
      }, type === "solve" ? 90000 : 20000);
      pending.current = { id, resolve, reject, timer };
      const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
      worker.current!.postMessage({ id, type, scramble, options, difficulty, baseUrl: new URL(`${basePath}/`, window.location.origin).href });
    });
  }
  async function solve(scramble: string, options: SearchOptions): Promise<SearchResult | null> {
    const run = begin();
    setBusy(true); setError(null); setProgress("初始化完整状态引擎");
    try {
      const response = await request("solve", scramble, structuredClone(options)) as SearchResult;
      if (run !== generation.current || !mounted.current) return null;
      setResult(response); setProgress(`${response.solutions.length} 条已验证解法`);
      return response;
    } catch (e) {
      if (run === generation.current && mounted.current && !(e instanceof DOMException && e.name === "AbortError")) setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally { if (run === generation.current && mounted.current) setBusy(false); }
  }
  async function generate(difficulty?: Difficulty): Promise<string | null> {
    const run = begin();
    setBusy(true); setError(null); setProgress("生成二阶随机状态打乱");
    try {
      const base = new URL(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/two-solver/scrambler/`, window.location.origin);
      if (difficulty && hasDifficulty(difficulty)) {
        const searchUrl = new URL("search.js", base).href;
        const [state, search, puzzle] = await Promise.all([
          request("sample", "", undefined, difficulty) as Promise<Uint8Array | null>,
          import(/* webpackIgnore: true */ searchUrl) as Promise<typeof import("cubing/search")>,
          cube2x2x2.kpuzzle(),
        ]);
        if (run !== generation.current || !mounted.current) return null;
        if (state) {
          const pattern = new KPattern(puzzle, { CORNERS: {
            pieces: Array.from(state, code => Math.floor(code / 3)), orientation: Array.from(state, code => code % 3),
          } });
          const solution = await search.experimentalSolve2x2x2(pattern);
          if (run !== generation.current || !mounted.current) return null;
          const normalized = await request("scramble", solution.invert().toString(), undefined, difficulty) as string | null;
          if (run !== generation.current || !mounted.current) return null;
          if (normalized) return normalized;
        }
        throw new Error("未找到符合难度的打乱，请重试或降低步数要求");
      }
      const moduleUrl = new URL("scramble.js", base).href;
      const { randomScrambleForEvent } = await import(/* webpackIgnore: true */ moduleUrl) as {
        randomScrambleForEvent: (event: string) => Promise<{ toString(): string }>;
      };
      for (let attempt = 0; attempt < 30; attempt++) {
        const scramble = (await randomScrambleForEvent("222")).toString();
        if (run !== generation.current || !mounted.current) return null;
        const normalized = await request("scramble", scramble) as string | null;
        if (run !== generation.current || !mounted.current) return null;
        if (normalized) return normalized;
      }
      throw new Error("未能生成满足至少 4 步还原条件的打乱，请重试");
    } catch (e) {
      if (run === generation.current && mounted.current && !(e instanceof DOMException && e.name === "AbortError")) setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally { if (run === generation.current && mounted.current) setBusy(false); }
  }
  // Store original wire messages; changing locale only changes their display.
  return { busy, progress: localizeEngineText(progress, locale),
    error: error === null ? null : localizeEngineText(error, locale), result, solve, generate, cancel };
}
