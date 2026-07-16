import type { FastifyPluginAsync } from "fastify";

const API_VERSION = "0.1.0";

export interface HealthResponse {
  status: "ok";
  version: string;
  timestamp: string;
  uptime: number;
}

export const healthRoutes: FastifyPluginAsync = async (fastify) => {
  /**
   * GET /
   * Health check endpoint — reports whether the API process is running.
   *
   * This endpoint is exempt from rate limiting so monitoring tools can poll
   * it without being throttled.
   *
   * @param _request - Incoming Fastify request (unused).
   * @param reply - Fastify reply object.
   * @returns Object containing status ("ok"), API version, current ISO timestamp,
   *   and process uptime in seconds.
   */
  fastify.get(
    "/",
    {
      config: {
        rateLimit: false,
      },
      schema: {
        tags: ["Health"],
        description: "Reports whether the API process is running.",
        response: {
          200: {
            type: "object",
            required: ["status", "version", "timestamp", "uptime"],
            properties: {
              status: { type: "string", enum: ["ok"] },
              version: { type: "string" },
              timestamp: { type: "string", format: "date-time" },
              uptime: { type: "number", minimum: 0 },
            },
          },
        },
      },
    },
    async (_request, reply) => {
      const response: HealthResponse = {
        status: "ok",
        version: API_VERSION,
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
      };

      return reply.code(200).send(response);
    },
  );
};
