import { handleRest } from "@/lib/rest/gateway";

// REST API v1. Each endpoint runs the matching ConnectRPC method (see src/lib/rest/endpoints.ts).
export const GET = handleRest;
export const POST = handleRest;
export const PUT = handleRest;
export const PATCH = handleRest;
export const DELETE = handleRest;
