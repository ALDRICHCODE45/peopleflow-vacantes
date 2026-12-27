import type { IncomingMessage, ServerResponse } from "node:http";

export declare const PORTAL_LINK: string;
export declare const INTERVIEW_LINK: string;
export declare function createClientPortalFixture(): { reset(): void; handle(request: IncomingMessage, response: ServerResponse, url: URL): boolean };
