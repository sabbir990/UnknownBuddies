import { handleApi } from "@/lib/api";
import { corsHeaders, withCors } from "@/lib/cors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handler(
  req: Request,
  ctx: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await ctx.params;
  try {
    return withCors(req, await handleApi(req, path));
  } catch (err) {
    console.error("API error", path.join("/"), err);
    return withCors(req, Response.json(
      { error: "Something went wrong. Please retry." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    ));
  }
}

export const GET = handler;
export const POST = handler;
export const DELETE = handler;

/** CORS preflight for the Firebase Hosting front-end. */
export function OPTIONS(req: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}
