import { RateLimitError } from '@/lib/db/errors';

interface BucketEntry {
  timestamps: number[];
}

const globalForRateLimit = globalThis as unknown as {
  __tripsplitRateBuckets?: Map<string, BucketEntry>;
};

function getBuckets(): Map<string, BucketEntry> {
  if (!globalForRateLimit.__tripsplitRateBuckets) {
    globalForRateLimit.__tripsplitRateBuckets = new Map();
  }
  return globalForRateLimit.__tripsplitRateBuckets;
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'local';
}

export function enforceRateLimit(
  req: Request,
  bucketName: string,
  options: { limit: number; windowMs: number }
): void {
  const ip = getClientIp(req);
  const key = `${bucketName}:${ip}`;
  const now = Date.now();
  const cutoff = now - options.windowMs;
  const buckets = getBuckets();

  const existing = buckets.get(key);
  const recent = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

  if (recent.length >= options.limit) {
    throw new RateLimitError();
  }

  recent.push(now);
  buckets.set(key, { timestamps: recent });

  // Prevent unbounded memory growth across many unique IPs
  if (buckets.size > 5000) {
    for (const [k, v] of buckets.entries()) {
      if (v.timestamps.every((t) => t <= cutoff)) {
        buckets.delete(k);
      }
    }
  }
}

export function resetRateLimitsForTests(): void {
  getBuckets().clear();
}
