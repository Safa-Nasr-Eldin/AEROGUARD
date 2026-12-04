"use client";

import { useEffect, useState } from "react";
import { DataError, parseCycles, parseScores, type Engine, type ScoreRow } from "@/lib/fleet";
import { Explorer } from "./Explorer";
import { MethodDialog } from "./MethodDialog";

interface Data {
  engines: Engine[];
  test: ScoreRow[];
  cv: ScoreRow[];
}
type Status = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; data: Data };

async function fetchText(file: string) {
  const response = await fetch(`/data/${file}`);
  if (!response.ok) throw new DataError(`Could not load /data/${file} (HTTP ${response.status}).`);
  return response.text();
}

async function loadData(): Promise<Data> {
  const [cycles, test, cv] = await Promise.all(
    ["fd001_test_cycles.csv", "fd001_test_scores.csv", "fd001_cv_scores.csv"].map(fetchText),
  );
  return {
    engines: parseCycles(cycles!),
    test: parseScores(test!, "fd001_test_scores.csv", ["all_test_endpoints", "actual_rul_50_or_less"]),
    cv: parseScores(cv!, "fd001_cv_scores.csv", ["training_cv_pooled"]),
  };
}

export function Aeroguard() {
  const [status, setStatus] = useState<Status>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    loadData().then(
      (data) => live && setStatus({ kind: "ready", data }),
      (error: unknown) => live && setStatus({ kind: "error", message: error instanceof Error ? error.message : String(error) }),
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  return (
    <>
      <header className="masthead">
        <a className="wordmark" href="#main">
          <span className="wordmark-name">AEROGUARD</span>
          <span className="wordmark-sub">Remaining useful life · FD001</span>
        </a>
        <nav aria-label="Sections">
          <a href="#main">Explorer</a>
          <a href="#fleet">Fleet results</a>
          <MethodDialog cvTerms={status.kind === "ready" ? (status.data.cv[0]?.expandedTerms ?? null) : null} />
        </nav>
      </header>
      <main id="main">
        {status.kind === "ready" && <Explorer {...status.data} />}
        {status.kind === "loading" && (
          <p className="status" role="status">Loading 100 recorded test engines…</p>
        )}
        {status.kind === "error" && (
          <div className="status status-error" role="alert">
            <h1>The engine records could not be loaded</h1>
            <p>{status.message}</p>
            <p>
              Run <code>npm run data:sync</code> in the <code>web</code> folder to copy the R exports from <code>explorer_data/</code>, then
              retry. If the exports themselves are missing, run <code>export_explorer_data.R</code> and <code>export_cv_scores.R</code> from the
              project root first.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setStatus({ kind: "loading" });
                setAttempt((n) => n + 1);
              }}
            >
              Retry
            </button>
          </div>
        )}
      </main>
      <footer className="colophon">
        <p>
          AEROGUARD · Modern Regression project. Data: NASA C-MAPSS FD001 recorded simulations. All model estimates come from R; this page only
          displays them. Engine drawing illustrative.
        </p>
      </footer>
    </>
  );
}
