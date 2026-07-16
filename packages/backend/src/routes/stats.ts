import type { FastifyPluginAsync } from 'fastify';
import { statsController } from '../controllers/statsController.js';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

let globalStatsCache: CacheEntry<Awaited<ReturnType<typeof statsController.getGlobalStats>>> | null = null;
let tvlCache: CacheEntry<Awaited<ReturnType<typeof statsController.getTVL>>> | null = null;
const CACHE_TTL_MS = 60 * 1000;

export const statsRoutes: FastifyPluginAsync = async (fastify) => {
  /**
   * GET /global
   * Returns aggregated global statistics across all registered organisations.
   *
   * Results are served from an in-process 60-second cache to avoid hammering
   * the database on burst traffic.
   *
   * @param _request - Incoming Fastify request (unused).
   * @param reply - Fastify reply object.
   * @returns Global stats including total organisations, total funded XLM/stroops,
   *   and total claimed XLM/stroops, plus cache metadata.
   */
  fastify.get(
    '/global',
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
            type: 'object',
            properties: {
              totalOrganizations: { type: 'number' },
              totalFundedStroops: { type: 'string' },
              totalFundedXlm: { type: 'string' },
              totalClaimedStroops: { type: 'string' },
              totalClaimedXlm: { type: 'string' },
              cachedAt: { type: 'string' },
              cacheExpiresAt: { type: 'string' },
            },
          },
        },
      },
    },
    async (_request, reply) => {
      const now = Date.now();
      if (globalStatsCache && now < globalStatsCache.expiresAt) {
        return reply.send(globalStatsCache.data);
      }
      const data = await statsController.getGlobalStats();
      globalStatsCache = { data, expiresAt: now + CACHE_TTL_MS };
      return reply.send(data);
    }
  );

  /**
   * GET /tvl
   * Returns the current Total Value Locked (TVL) across all organisation budgets.
   *
   * Results are served from an in-process 60-second cache. Accepts an optional
   * `format` query parameter to control numeric formatting.
   *
   * @param request - Incoming Fastify request. Optional query: `format` ("full" | "short").
   * @param reply - Fastify reply object.
   * @returns TVL in USD and the timestamp of the last update.
   */
  fastify.get(
    '/tvl',
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: '1 minute',
        },
      },
      schema: {
        querystring: {
          type: 'object',
          properties: {
            format: { type: 'string', enum: ['full', 'short'] },
          },
        },
        response: {
          200: {
            type: 'object',
            properties: {
              tvlUSD: { type: 'string' },
              lastUpdated: { type: 'string' },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const now = Date.now();
      const format = (request.query as { format?: string }).format ?? 'full';
      if (tvlCache && now < tvlCache.expiresAt) {
        return reply.send(tvlCache.data);
      }
      const data = await statsController.getTVL(format as 'full' | 'short');
      tvlCache = { data, expiresAt: now + CACHE_TTL_MS };
      return reply.send(data);
    }
  );

  /**
   * GET /top-maintainers
   * Returns a ranked list of maintainers ordered by total earnings.
   *
   * @param _request - Incoming Fastify request (unused).
   * @param reply - Fastify reply object.
   * @returns Array of top maintainers with address, total earnings in XLM/stroops,
   *   and count of organisations they have assisted.
   */
  fastify.get(
    '/top-maintainers',
    {
      config: {
        rateLimit: {
          max: 20,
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
                address: { type: 'string' },
                totalEarningsXlm: { type: 'string' },
                totalEarningsStroops: { type: 'string' },
                organizationsAssisted: { type: 'number' },
              },
            },
          },
        },
      },
    },
    async (_request, reply) => {
      const data = await statsController.getTopMaintainers();
      return reply.send(data);
    }
  );

  /**
   * GET /funds-raised
   * Returns the total funds raised across all organisations, derived from a
   * single optimised PostgreSQL aggregation over the `FundingEvent` table.
   *
   * This endpoint replaces the previous N+1 Stellar RPC approach used by
   * `getGlobalStats()` and is the primary resolution for issue #16.
   *
   * Query Parameters:
   *   - fromDate: ISO date string — only include events on/after this date (optional)
   *   - toDate:   ISO date string — only include events on/before this date (optional)
   *
   * @example
   * GET /api/stats/funds-raised
   * GET /api/stats/funds-raised?fromDate=2024-01-01&toDate=2024-12-31
   */
  fastify.get(
    "/funds-raised",
    {
      schema: {
        querystring: {
          type: "object",
          properties: {
            fromDate: { type: "string", format: "date-time" },
            toDate:   { type: "string", format: "date-time" },
          },
        },
        response: {
          200: {
            type: "object",
            properties: {
              totalFundsRaisedStroops: { type: "string" },
              totalFundsRaisedXlm:    { type: "string" },
              totalFundingEvents:     { type: "number" },
              distinctOrgsCount:      { type: "number" },
              fromDate:               { type: "string" },
              toDate:                 { type: "string" },
              cachedAt:               { type: "string" },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { fromDate, toDate } = request.query as {
        fromDate?: string;
        toDate?: string;
      };
      const data = await statsController.getTotalFundsRaised(fromDate, toDate);
      return reply.send(data);
    }
  );
};
