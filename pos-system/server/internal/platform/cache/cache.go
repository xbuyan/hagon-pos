package cache

import (
	"context"
	"log"
	"os"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
)

var (
	rdb        *redis.Client
	useRedis   bool
	memCache   = make(map[string]cacheItem)
	memCacheMu sync.RWMutex
)

type cacheItem struct {
	value     []byte
	expiresAt time.Time
}

// InitCache initializes the connection to Redis. If Redis is unavailable, it falls back to in-memory caching.
func InitCache() {
	redisURL := os.Getenv("REDIS_URL")
	if redisURL == "" {
		log.Println("REDIS_URL not set, falling back to in-memory caching")
		return
	}

	opt, err := redis.ParseURL(redisURL)
	if err != nil {
		log.Printf("failed to parse REDIS_URL: %v. Using in-memory cache.", err)
		return
	}

	rdb = redis.NewClient(opt)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()

	if err := rdb.Ping(ctx).Err(); err != nil {
		log.Printf("failed to connect to Redis: %v. Using in-memory cache.", err)
		rdb.Close()
		rdb = nil
	} else {
		log.Println("connected to Redis successfully")
		useRedis = true
	}
}

// SetCache sets a key-value pair in Redis or the in-memory cache with a TTL.
func SetCache(ctx context.Context, key string, val []byte, ttl time.Duration) {
	if useRedis && rdb != nil {
		if err := rdb.Set(ctx, key, val, ttl).Err(); err != nil {
			log.Printf("failed to set redis cache key %s: %v", key, err)
		}
		return
	}

	memCacheMu.Lock()
	defer memCacheMu.Unlock()
	memCache[key] = cacheItem{
		value:     val,
		expiresAt: time.Now().Add(ttl),
	}
}

// GetCache retrieves a key from Redis or the in-memory cache.
func GetCache(ctx context.Context, key string) ([]byte, bool) {
	if useRedis && rdb != nil {
		val, err := rdb.Get(ctx, key).Bytes()
		if err == nil {
			return val, true
		}
		return nil, false
	}

	memCacheMu.RLock()
	defer memCacheMu.RUnlock()
	item, ok := memCache[key]
	if !ok {
		return nil, false
	}
	if time.Now().After(item.expiresAt) {
		return nil, false
	}
	return item.value, true
}

// ClearCache clears keys matching the pattern or resets the in-memory cache.
func ClearCache(ctx context.Context, pattern string) {
	if useRedis && rdb != nil {
		keys, err := rdb.Keys(ctx, pattern).Result()
		if err == nil && len(keys) > 0 {
			rdb.Del(ctx, keys...)
		}
		return
	}

	memCacheMu.Lock()
	defer memCacheMu.Unlock()
	memCache = make(map[string]cacheItem)
}
