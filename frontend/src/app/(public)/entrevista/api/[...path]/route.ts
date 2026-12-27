import { relay } from "@/features/interview-guest/relay";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = async (request: Request, { params }: { params: Promise<{ path: string[] }> }) => relay(request, (await params).path);

export const GET = handler;
export const POST = handler;
