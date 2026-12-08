import { toNextJsHandler } from "better-auth/next-js";
import { server } from "@/server";

export const { GET, POST } = toNextJsHandler((request: Request) => server().auth.handler(request));
