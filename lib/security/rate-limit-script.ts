// Atomic first-request window, evaluated only on the rate-limit namespace.
// Keep the actual policy in one place so disposable Redis tests use the same script.
export const FIXED_WINDOW_SCRIPT = [
  "local key = KEYS[1]",
  "local limit = tonumber(ARGV[1])",
  "local window = tonumber(ARGV[2])",
  "if not limit or limit < 1 or not window or window < 1 then return redis.error_reply('invalid policy') end",
  "local raw = redis.call('GET', key)",
  "if not raw then",
  "  redis.call('SET', key, '1', 'EX', window)",
  "  return {1, window}",
  "end",
  "local count = tonumber(raw)",
  "local ttl = redis.call('TTL', key)",
  "if not count or count < 1 or count ~= math.floor(count) or ttl < 0 or ttl > window then",
  "  return redis.error_reply('invalid limiter state')",
  "end",
  "if count >= limit then return {0, math.max(1, ttl)} end",
  "redis.call('INCR', key)",
  "return {1, math.max(1, ttl)}",
].join('\n')
