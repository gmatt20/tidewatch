import type { Alert } from "@/lib/types";
import { pacificTime } from "./format";

export function Alerts({ alerts, unavailable }: { alerts: Alert[]; unavailable: boolean }) {
  if (unavailable) {
    return (
      <p className="font-light text-ash">
        We couldn&apos;t load National Weather Service alerts. Check{" "}
        <a
          href="https://www.weather.gov/sgx/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-mist underline underline-offset-4"
        >
          weather.gov
        </a>
        .
      </p>
    );
  }

  if (alerts.length === 0) {
    return <p className="font-light text-ash">No active National Weather Service alerts for your street right now.</p>;
  }

  return (
    <ul className="space-y-3">
      {alerts.map((alert) => (
        <li key={alert.url + alert.headline} className="border border-flood/60 p-4">
          <p className="font-display text-[10px] tracking-[0.19em] text-flood uppercase">
            {alert.event} · {alert.severity}
          </p>
          <p className="mt-2 leading-relaxed font-light">{alert.headline}</p>
          {(alert.onset || alert.ends) && (
            <p className="mt-2 text-sm font-light text-ash">
              {alert.onset && `From ${pacificTime(alert.onset)}`}
              {alert.onset && alert.ends && " · "}
              {alert.ends && `Until ${pacificTime(alert.ends)}`}
            </p>
          )}
          <a
            href={alert.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-block text-sm font-light text-mist underline underline-offset-4"
          >
            Read the alert ↗
          </a>
        </li>
      ))}
    </ul>
  );
}
