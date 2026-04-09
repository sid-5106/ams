import 'server-only';

import Redis from 'ioredis';

type CacheEnvelope<T> = {
  value: T;
  createdAt: string;
};

type MemoryEntry = {
  value: string;
  expiresAt: number;
};

const CACHE_PREFIX = process.env.ASSISTANT_CACHE_PREFIX || 'incident_assistant';

const memoryStore = new Map<string, MemoryEntry>();
let redisClient: Redis | null | undefined;

function namespacedKey(key: string) {
  return `${CACHE_PREFIX}:${key}`;
}

function getRedisClient() {
  if (redisClient !== undefined) {
    return redisClient;
  }

  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    redisClient = null;
    return redisClient;
  }

  redisClient = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
    enableAutoPipelining: true,
    lazyConnect: true,
    tls: redisUrl.startsWith('rediss://') ? {} : undefined,
  });

  redisClient.on('error', () => {
    // Ignore Redis errors and allow memory fallback.
  });

  return redisClient;
}

export async function getAssistantCache<T>(key: string): Promise<T | null> {
  const finalKey = namespacedKey(key);
  const client = getRedisClient();

  if (client) {
    try {
      if (client.status === 'wait') {
        await client.connect();
      }
      const raw = await client.get(finalKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as CacheEnvelope<T>;
      return parsed.value;
    } catch {
      // Fall through to memory cache.
    }
  }

  const entry = memoryStore.get(finalKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryStore.delete(finalKey);
    return null;
  }

  try {
    const parsed = JSON.parse(entry.value) as CacheEnvelope<T>;
    return parsed.value;
  } catch {
    memoryStore.delete(finalKey);
    return null;
  }
}

export async function setAssistantCache<T>(
  key: string,
  value: T,
  ttlSeconds: number
): Promise<void> {
  const finalKey = namespacedKey(key);
  const payload = JSON.stringify({
    value,
    createdAt: new Date().toISOString(),
  } satisfies CacheEnvelope<T>);

  const client = getRedisClient();
  if (client) {
    try {
      if (client.status === 'wait') {
        await client.connect();
      }
      await client.set(finalKey, payload, 'EX', Math.max(1, ttlSeconds));
      return;
    } catch {
      // Fall through to memory cache.
    }
  }

  memoryStore.set(finalKey, {
    value: payload,
    expiresAt: Date.now() + Math.max(1, ttlSeconds) * 1000,
  });
}

export async function delAssistantCache(key: string): Promise<void> {
  const finalKey = namespacedKey(key);
  const client = getRedisClient();

  if (client) {
    try {
      if (client.status === 'wait') {
        await client.connect();
      }
      await client.del(finalKey);
    } catch {
      // Continue to memory delete.
    }
  }

  memoryStore.delete(finalKey);
}

export function hasRedisConfigured() {
  return Boolean(process.env.REDIS_URL);
}
