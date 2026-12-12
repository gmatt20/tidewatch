/** POST { address } returns a Briefing. Not implemented yet (issue #7). */
export async function POST() {
  return Response.json(
    { error: { code: "NOT_IMPLEMENTED", message: "The briefing API is not ready yet." } },
    { status: 501 },
  );
}
