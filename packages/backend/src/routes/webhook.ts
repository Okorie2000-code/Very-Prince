import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { webhookService } from "../services/webhookService.js";
import { stellarService } from "../services/stellarService.js";

const WebhookConfigBody = z.object({
  url: z.string().url(),
});

export const webhookRoutes: FastifyPluginAsync = async (fastify) => {
  // Simple auth middleware for these routes
  // In a real app, this would use fastify.jwt.verify()
  fastify.addHook("preHandler", async (request, reply) => {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return reply.status(401).send({ error: "Unauthorized", message: "Missing or invalid token" });
    }
    
    // MOCK: Extracting public key from token (assuming token is just the public key for now)
    // TODO: Implement real JWT verification
    const token = authHeader.split(" ")[1];
    (request as any).user = { publicKey: token };
  });

  /**
   * GET /
   * Returns the webhook configuration for an organisation.
   *
   * Requires Bearer token authentication. The caller must be an admin of the
   * organisation. The webhook secret is masked in this response; use GET /reveal
   * to retrieve the plain-text secret.
   *
   * @param request - Incoming Fastify request. Route param: `orgId`.
   * @param reply - Fastify reply object.
   * @returns Webhook URL and a flag indicating whether a secret is configured.
   */
  fastify.get("/", async (request, reply) => {
    const { orgId } = request.params as { orgId: string };
    const user = (request as any).user;

    // Verify admin
    try {
      const org = await stellarService.readOrganization(orgId);
      // Multi-admin support check (from my previous edit in lib.rs)
      const admins = org.admins as any[];
      const isAdmin = admins.some(admin => String(admin) === user.publicKey);
      
      if (!isAdmin) {
        return reply.status(403).send({ error: "Forbidden", message: "Only organization admins can manage webhooks" });
      }

      const config = await webhookService.getConfig(orgId);
      if (!config) {
        return reply.send({ url: "", hasSecret: false });
      }

      return reply.send({
        url: config.url,
        hasSecret: true,
        // Mask the secret unless it's a reveal request (separate endpoint)
        secret: "********************************"
      });
    } catch (error) {
      return reply.status(500).send({ error: "Failed to fetch webhook config" });
    }
  });

  /**
   * POST /
   * Creates or updates the webhook configuration for an organisation.
   *
   * Requires Bearer token authentication. The caller must be an admin of the
   * organisation. A new HMAC secret is generated automatically when the URL
   * is first set.
   *
   * @param request - Incoming Fastify request. Route param: `orgId`. Body: `{ url }`.
   * @param reply - Fastify reply object.
   * @returns Updated webhook configuration object.
   */
  fastify.post("/", async (request, reply) => {
    const { orgId } = request.params as { orgId: string };
    const user = (request as any).user;
    const { url } = WebhookConfigBody.parse(request.body);

    try {
      const org = await stellarService.readOrganization(orgId);
      const admins = org.admins as any[];
      const isAdmin = admins.some(admin => String(admin) === user.publicKey);
      
      if (!isAdmin) {
        return reply.status(403).send({ error: "Forbidden", message: "Only organization admins can manage webhooks" });
      }

      const config = await webhookService.updateConfig(orgId, url);
      return reply.send(config);
    } catch (error) {
      return reply.status(500).send({ error: "Failed to update webhook config" });
    }
  });

  /**
   * GET /deliveries
   * Returns the delivery history for the organisation's webhook.
   *
   * Requires Bearer token authentication. The caller must be an admin of the
   * organisation.
   *
   * @param request - Incoming Fastify request. Route param: `orgId`.
   * @param reply - Fastify reply object.
   * @returns Array of past webhook delivery records, or an empty array if none exist.
   */
  fastify.get("/deliveries", async (request, reply) => {
    const { orgId } = request.params as { orgId: string };
    const user = (request as any).user;

    try {
      const org = await stellarService.readOrganization(orgId);
      const admins = org.admins as any[];
      const isAdmin = admins.some(admin => String(admin) === user.publicKey);
      
      if (!isAdmin) {
        return reply.status(403).send({ error: "Forbidden", message: "Only organization admins can view deliveries" });
      }

      const config = await webhookService.getConfig(orgId);
      return reply.send(config?.deliveries || []);
    } catch (error) {
      return reply.status(500).send({ error: "Failed to fetch deliveries" });
    }
  });

  /**
   * POST /test
   * Sends a test payload to the organisation's configured webhook URL.
   *
   * Requires Bearer token authentication. The caller must be an admin of the
   * organisation. Useful for verifying webhook connectivity and payload format.
   *
   * @param request - Incoming Fastify request. Route param: `orgId`.
   * @param reply - Fastify reply object.
   * @returns Result of the test delivery attempt, including HTTP status received.
   */
  fastify.post("/test", async (request, reply) => {
    const { orgId } = request.params as { orgId: string };
    const user = (request as any).user;

    try {
      const org = await stellarService.readOrganization(orgId);
      const admins = org.admins as any[];
      const isAdmin = admins.some(admin => String(admin) === user.publicKey);
      
      if (!isAdmin) {
        return reply.status(403).send({ error: "Forbidden", message: "Only organization admins can test webhooks" });
      }

      const result = await webhookService.sendTestWebhook(orgId);
      return reply.send(result);
    } catch (error) {
      return reply.status(500).send({ error: "Test webhook failed", message: error instanceof Error ? error.message : "Unknown error" });
    }
  });

  /**
   * GET /reveal
   * Returns the plain-text HMAC signing secret for the organisation's webhook.
   *
   * Requires Bearer token authentication. The caller must be an admin of the
   * organisation. Use this endpoint sparingly; the secret should be stored
   * securely by the caller and not requested on every page load.
   *
   * @param request - Incoming Fastify request. Route param: `orgId`.
   * @param reply - Fastify reply object.
   * @returns Object containing the plain-text webhook secret.
   */
  fastify.get("/reveal", async (request, reply) => {
    const { orgId } = request.params as { orgId: string };
    const user = (request as any).user;

    try {
      const org = await stellarService.readOrganization(orgId);
      const admins = org.admins as any[];
      const isAdmin = admins.some(admin => String(admin) === user.publicKey);
      
      if (!isAdmin) {
        return reply.status(403).send({ error: "Forbidden", message: "Only organization admins can reveal secrets" });
      }

      const config = await webhookService.getConfig(orgId);
      return reply.send({ secret: config?.secret });
    } catch (error) {
      return reply.status(500).send({ error: "Failed to reveal secret" });
    }
  });
};
