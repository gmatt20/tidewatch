import type { Alert } from "@/lib/types";
import { pacificTime } from "./format";

export function Alerts({ alerts, unavailable }: { alerts: Alert[]; unavailable: boolean }) {
  if (unavailable) {
    return (
      <p className="font-text text-ink-secondary">
        We couldn&apos;t load National Weather Service alerts. Check{" "}
        <a href="https://www.weather.gov/sgx/" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
          weather.gov
        </a>
        .
      </p>
    );
  }

  if (alerts.length === 0) {
    return <p className="font-text text-ink-secondary">No active National Weather Service alerts for your street right now.</p>;
  }

  return (
    <ul className="space-y-3">
      {alerts.map((alert) => (
        <li key={alert.url + alert.headline} className="rounded-sm bg-risk-watch/10 p-4">
          <p className="font-ui text-sm text-risk-watch">
            {alert.event} · {alert.severity}
          </p>
          <p className="mt-1.5 font-text leading-[1.4]">{alert.headline}</p>
          {(alert.onset || alert.ends) && (
            <p className="mt-1.5 font-ui text-sm text-ink-secondary">
              {alert.onset && `From ${pacificTime(alert.onset)}`}
              {alert.onset && alert.ends && " · "}
              {alert.ends && `Until ${pacificTime(alert.ends)}`}
            </p>
          )}
          <a
            href={alert.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-block font-ui text-sm text-primary hover:underline"
          >
            Read the alert ↗
          </a>
        </li>
      ))}
    </ul>
  );
}
