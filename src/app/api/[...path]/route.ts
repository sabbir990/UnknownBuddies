import { handleApi } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handler(
  req: Request,
  ctx: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await ctx.params;
  try {
    return await handleApi(req, path);
  } catch (err) {
    console.error("API error", path.join("/"), err);
    return Response.json(
      { error: "Something went wrong. Please retry." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export const GET = handler;
export const POST = handler;
export const DELETE = handler;
