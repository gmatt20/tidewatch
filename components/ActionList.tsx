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
    <ol className="divide-y divide-fog/60">
      {actions.map((action) => {
        const checked = done.has(action.id);
        return (
          <li key={action.id} className="flex gap-4 py-5 first:pt-0 last:pb-0">
            <input
              id={`action-${action.id}`}
              type="checkbox"
              checked={checked}
              onChange={() => toggle(action.id)}
              className="mt-0.5 size-5 shrink-0 cursor-pointer accent-primary"
            />
            <div className="min-w-0">
              <label
                htmlFor={`action-${action.id}`}
                className={`cursor-pointer font-ui text-base leading-snug ${checked ? "text-slate line-through" : ""}`}
              >
                {action.title}
              </label>
              {action.deadline && (
                <p className="mt-1.5 font-ui text-sm text-primary">By {pacificTime(action.deadline)}</p>
              )}
              <p className="mt-1.5 font-text leading-[1.4] text-ink-secondary">{action.detail}</p>
              {action.sources.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {action.sources.map((source) => (
                    <a
                      key={source.url}
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 max-w-full items-center rounded-pill bg-primary/10 px-4 font-ui text-sm text-ink hover:bg-primary/15"
                    >
                      <span className="truncate">{source.title}</span>
                      <span aria-hidden="true" className="ml-1.5 text-ink-secondary">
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
