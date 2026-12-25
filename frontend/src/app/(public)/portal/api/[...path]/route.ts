import { relay } from "@/features/client-portal/relay";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = async (request: Request, { params }: { params: Promise<{ path: string[] }> }) => relay(request, (await params).path.join("/"));

export const GET = handler;
export const PUT = handler;
export const POST = handler;
