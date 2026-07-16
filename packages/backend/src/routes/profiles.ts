/**
 * @file profiles.ts
 * @description Public profile routes for the PayoutRegistry API.
 *
 * Registered at: /api/profiles (see src/index.ts)
 *
 * ## Available Endpoints
 *
 * GET /:address/stats — Aggregate historical payout stats for a wallet address
 */

import type { FastifyPluginAsync } from 'fastify';
import { stellarService } from '../services/stellarService.js';

export const profileRoutes: FastifyPluginAsync = async (fastify) => {
  /**
   * GET /:address/stats
   * Returns aggregated payout statistics for a given Stellar wallet address.
   *
   * This endpoint is fully public — no authentication is required.
   *
   * @param request - Incoming Fastify request. Params: `address` — Stellar public key (G...).
   * @param reply - Fastify reply object.
   * @returns Object with total earnings in XLM/stroops, list of organisation IDs,
   *   and a detailed payout timeline. BigInt values are serialised as strings.
   */
  fastify.get(
    '/:address/stats',
    {},
    async (request, reply) => {
      const { address } = (request.params as { address: string });
      try {
        const stats = await stellarService.readProfileStats(address);
        return reply.send({
          address: stats.address,
          totalStroops: stats.totalStroops.toString(),
          totalXlm: stats.totalXlm,
          orgIds: stats.orgIds,
          payouts: stats.payouts.map((p) => ({
            orgId: p.orgId,
            amountStroops: p.amountStroops.toString(),
            ledger: p.ledger,
            ledgerClosedAt: p.ledgerClosedAt,
            txHash: p.txHash,
          })),
        });
      } catch (err) {
        request.log.error(err);
        return reply.status(500).send({ error: 'Failed to fetch profile stats' });
      }
    }
  );
};
