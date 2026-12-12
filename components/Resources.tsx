import type { Resource } from "@/lib/types";

export function Resources({ resources }: { resources: Resource[] }) {
  if (resources.length === 0) {
    return <p className="font-light text-ash">No local resources found for this briefing.</p>;
  }

  return (
    <ul className="divide-y divide-mist/15">
      {resources.map((resource) => (
        <li key={`${resource.name}-${resource.url}`} className="py-5 first:pt-0 last:pb-0">
          <p className="font-display text-[12px] tracking-[0.12em] text-mist uppercase">{resource.name}</p>
          <p className="mt-1.5 text-sm font-light text-ash">{resource.detail}</p>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm font-light">
            {resource.phone && (
              <a href={`tel:${resource.phone.replace(/[^\d+]/g, "")}`} className="text-mist underline-offset-4 hover:underline">
                {resource.phone}
              </a>
            )}
            <a
              href={resource.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-mist underline-offset-4 hover:underline"
            >
              Website ↗
            </a>
          </div>
        </li>
      ))}
    </ul>
  );
}
