import type { Resource } from "@/lib/types";

export function Resources({ resources }: { resources: Resource[] }) {
  if (resources.length === 0) {
    return <p className="font-text text-ink-secondary">No local resources found for this briefing.</p>;
  }

  return (
    <ul className="divide-y divide-fog/60">
      {resources.map((resource) => (
        <li key={`${resource.name}-${resource.url}`} className="py-4 first:pt-0 last:pb-0">
          <p className="font-ui">{resource.name}</p>
          <p className="mt-1 font-text text-sm text-ink-secondary">{resource.detail}</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-ui text-sm">
            {resource.phone && (
              <a href={`tel:${resource.phone.replace(/[^\d+]/g, "")}`} className="text-primary hover:underline">
                {resource.phone}
              </a>
            )}
            <a href={resource.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
              Website ↗
            </a>
          </div>
        </li>
      ))}
    </ul>
  );
}
