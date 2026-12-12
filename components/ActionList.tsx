"use client";

import { useState } from "react";
import type { Action } from "@/lib/types";
import { pacificTime } from "./format";

export function ActionList({ actions }: { actions: Action[] }) {
  const [done, setDone] = useState<Set<string>>(new Set());

  const toggle = (id: string) =>
    setDone((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <ol className="divide-y divide-mist/15">
      {actions.map((action, i) => {
        const checked = done.has(action.id);
        return (
          <li key={action.id} className="flex gap-5 py-6 first:pt-0 last:pb-0">
            <button
              type="button"
              role="checkbox"
              aria-checked={checked}
              aria-labelledby={`action-${action.id}`}
              onClick={() => toggle(action.id)}
              className={`grid size-7 shrink-0 cursor-pointer place-items-center border font-display text-[10px] transition-colors ${
                checked ? "border-mist bg-mist text-void" : "border-mist/40 text-ash hover:border-mist"
              }`}
            >
              {checked ? "✓" : String(i + 1).padStart(2, "0")}
            </button>
            <div className="min-w-0">
              <p
                id={`action-${action.id}`}
                className={`font-display text-[13px] leading-snug tracking-[0.12em] uppercase ${checked ? "text-ash/50 line-through" : "text-mist"}`}
              >
                {action.title}
              </p>
              {action.deadline && (
                <p className="mt-2 font-display text-[10px] tracking-[0.19em] text-water uppercase">
                  By {pacificTime(action.deadline)}
                </p>
              )}
              <p className="mt-2 leading-relaxed font-light text-ash">{action.detail}</p>
              {action.sources.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {action.sources.map((source) => (
                    <a
                      key={source.url}
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 max-w-full items-center border border-mist/25 px-3 text-[12px] font-light text-ash transition-colors hover:border-mist hover:text-mist"
                    >
                      <span className="truncate">{source.title}</span>
                      <span aria-hidden="true" className="ml-2">
                        ↗
                      </span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
