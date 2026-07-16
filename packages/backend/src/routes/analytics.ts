import type { FastifyPluginAsync } from 'fastify';
import { analyticsController } from '../controllers/analyticsController.js';

export const analyticsRoutes: FastifyPluginAsync = async (fastify) => {
  /**
   * GET /leaderboard
   * Returns a ranked leaderboard of wallets ordered by total USD volume.
   *
   * Results are derived from indexed transaction data. Rate-limited to
   * 30 requests per minute.
   *
   * @param _request - Incoming Fastify request (unused).
   * @param reply - Fastify reply object.
   * @returns Array of leaderboard entries, each with rank, wallet address,
   *   truncated address, and total volume in USD.
   */
  fastify.get(
    '/leaderboard',
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: '1 minute',
        },
      },
      schema: {
        response: {
          200: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                rank: { type: 'integer' },
                walletAddress: { type: 'string' },
                truncatedAddress: { type: 'string' },
                volumeUSD: { type: 'number' },
              },
            },
          },
        },
      },
    },
    async (_request, reply) => {
      const result = await analyticsController.getLeaderboard();
      return reply.send(result);
    }
  );
};
