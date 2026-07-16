import type { FastifyPluginAsync } from 'fastify';
import { emitSSEEvent } from '../services/sse.ts';

const sseConnections = new Set<any>();

export { emitSSEEvent };

export const eventsRoutes: FastifyPluginAsync = async (fastify) => {
  /**
   * GET /stream
   * Opens a Server-Sent Events (SSE) stream for real-time event updates.
   *
   * The connection sends an initial `connected` event followed by periodic
   * `heartbeat` events every 30 seconds to keep the connection alive. The
   * server pushes contract events (e.g. payout allocations, org funding) to
   * all active SSE clients via {@link emitSSEEvent}.
   *
   * Rate-limited to 10 new connections per minute to prevent abuse.
   *
   * @param request - Incoming Fastify request. Listens on `close` to clean up
   *   the connection and heartbeat interval.
   * @param reply - Fastify reply object used to write raw SSE frames.
   * @returns An open SSE stream (reply is not finalised until the client disconnects).
   */
  fastify.get(
    '/stream',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 minute',
        },
      },
    },
    (request, reply) => {
      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Cache-Control',
      });

      sseConnections.add(reply.raw);
      reply.raw.write('event: connected\ndata: ' + JSON.stringify({ timestamp: Date.now() }) + '\n\n');

      request.raw.on('close', () => {
        sseConnections.delete(reply.raw);
      });

      const heartbeat = setInterval(() => {
        try {
          reply.raw.write('event: heartbeat\ndata: ' + JSON.stringify({ timestamp: Date.now() }) + '\n\n');
        } catch {
          clearInterval(heartbeat);
          sseConnections.delete(reply.raw);
        }
      }, 30000);

      request.raw.on('close', () => {
        clearInterval(heartbeat);
      });

      return reply;
    }
  );
};
