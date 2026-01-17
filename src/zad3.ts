type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const MetricsStore = {
    data: new Map<string, { calls: number; errors: number; totalTime: number; times: number[] }>(),
    record(method: string, duration: number, error: boolean) {
        if (!this.data.has(method)) this.data.set(method, { calls: 0, errors: 0, totalTime: 0, times: [] });
        const m = this.data.get(method)!;
        m.calls++;
        m.totalTime += duration;
        m.times.push(duration);
        if (error) m.errors++;
    },
    getStats(method: string) {
        const m = this.data.get(method);
        if (!m) return null;
        const sorted = [...m.times].sort((a, b) => a - b);
        return {
            calls: m.calls,
            errors: m.errors,
            errorRate: (m.errors / m.calls * 100).toFixed(1) + '%',
            avgTime: (m.totalTime / m.calls).toFixed(2) + 'ms',
            p95: (sorted[Math.floor(sorted.length * 0.95)] || 0).toFixed(2) + 'ms'
        };
    },
    report() {
        console.log("\n📊 METRICS REPORT:");
        this.data.forEach((_, key) => console.log(`  ${key}:`, this.getStats(key)));
    },
    clear() { this.data.clear(); }
};

const CacheStore = {
    data: new Map<string, { value: any; expires: number }>(),
    get(key: string): any {
        const item = this.data.get(key);
        if (!item || Date.now() > item.expires) {
            this.data.delete(key);
            return undefined;
        }
        return item.value;
    },
    set(key: string, value: any, ttl: number) {
        this.data.set(key, { value, expires: Date.now() + ttl });
    },
    clear() { this.data.clear(); }
};

const ThrottleStore = new Map<string, number[]>();

function delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function Log(level: LogLevel = 'info') {
    const levels: LogLevel[] = ['debug', 'info', 'warn', 'error'];
    const shouldLog = (l: LogLevel) => levels.indexOf(l) >= levels.indexOf(level);

    return function(_target: Object, propertyKey: string, descriptor: PropertyDescriptor) {
        const originalMethod = descriptor.value;

        descriptor.value = async function(...args: any[]) {
            if (shouldLog('debug')) console.log(`[DEBUG] ${propertyKey} called with:`, JSON.stringify(args));
            try {
                const result = await originalMethod.apply(this, args);
                if (shouldLog('info')) console.log(`[INFO] ${propertyKey} completed`);
                return result;
            } catch (error: any) {
                if (shouldLog('error')) console.log(`[ERROR] ${propertyKey} failed: ${error.message}`);
                throw error;
            }
        };

        return descriptor;
    };
}

function Metrics() {
    return function(_target: Object, propertyKey: string, descriptor: PropertyDescriptor) {
        const originalMethod = descriptor.value;

        descriptor.value = async function(...args: any[]) {
            const start = Date.now();
            let hasError = false;
            try {
                const result = await originalMethod.apply(this, args);
                return result;
            } catch (error) {
                hasError = true;
                throw error;
            } finally {
                MetricsStore.record(propertyKey, Date.now() - start, hasError);
            }
        };

        return descriptor;
    };
}

function Throttle(maxCalls: number, windowMs: number) {
    return function(_target: Object, propertyKey: string, descriptor: PropertyDescriptor) {
        const originalMethod = descriptor.value;

        descriptor.value = async function(...args: any[]) {
            const now = Date.now();

            if (!ThrottleStore.has(propertyKey)) {
                ThrottleStore.set(propertyKey, []);
            }

            const calls = ThrottleStore.get(propertyKey)!;
            const validCalls = calls.filter(t => now - t < windowMs);

            if (validCalls.length >= maxCalls) {
                throw new Error(`Throttled: ${propertyKey} (max ${maxCalls} calls per ${windowMs}ms)`);
            }

            validCalls.push(now);
            ThrottleStore.set(propertyKey, validCalls);

            return originalMethod.apply(this, args);
        };

        return descriptor;
    };
}

function Retry(attempts: number = 3, delayMs: number = 100, backoffMultiplier: number = 2) {
    return function(_target: Object, propertyKey: string, descriptor: PropertyDescriptor) {
        const originalMethod = descriptor.value;

        descriptor.value = async function(...args: any[]) {
            let lastError: Error = new Error('Unknown error');

            for (let attempt = 1; attempt <= attempts; attempt++) {
                try {
                    return await originalMethod.apply(this, args);
                } catch (error: any) {
                    lastError = error;
                    console.log(`[RETRY] ${propertyKey} attempt ${attempt}/${attempts} failed: ${error.message}`);

                    if (attempt < attempts) {
                        const waitTime = delayMs * Math.pow(backoffMultiplier, attempt - 1);
                        await delay(waitTime);
                    }
                }
            }

            throw lastError;
        };

        return descriptor;
    };
}

function CacheFunction(ttlMs: number = 60000) {
    return function(_target: Object, propertyKey: string, descriptor: PropertyDescriptor) {
        const originalMethod = descriptor.value;

        descriptor.value = async function(...args: any[]) {
            const cacheKey = `${propertyKey}:${JSON.stringify(args)}`;
            const cached = CacheStore.get(cacheKey);

            if (cached !== undefined) {
                console.log(`[CACHE HIT] ${propertyKey}`);
                return cached;
            }

            console.log(`[CACHE MISS] ${propertyKey}`);
            const result = await originalMethod.apply(this, args);
            CacheStore.set(cacheKey, result, ttlMs);
            return result;
        };

        return descriptor;
    };
}

class ApiService {
    private failCounter: number = 0;

    @Log('info')
    @Metrics()
    @CacheFunction(5000)
    async getUser(id: number): Promise<{ id: number; name: string }> {
        await delay(10);
        if (id <= 0) throw new Error("Invalid ID");
        return { id, name: `User_${id}` };
    }

    @Log('info')
    @Metrics()
    @Retry(3, 50, 2)
    async unreliableService(): Promise<string> {
        this.failCounter++;
        if (this.failCounter % 3 !== 0) {
            throw new Error("Service temporarily unavailable");
        }
        return "Success after retries!";
    }

    @Log('info')
    @Metrics()
    @Throttle(3, 1000)
    async rateLimitedApi(data: string): Promise<string> {
        await delay(5);
        return `Processed: ${data}`;
    }

    @Log('info')
    @Metrics()
    @Retry(2, 100, 2)
    @CacheFunction(3000)
    async fetchData(endpoint: string): Promise<object> {
        await delay(20);
        return { endpoint, data: "sample", timestamp: Date.now() };
    }
}

async function runTests() {
    const api = new ApiService();

    console.log("=== TEST 1: Cache ===");
    console.log("Result 1:", await api.getUser(1));
    console.log("Result 2:", await api.getUser(1));
    console.log("Result 3:", await api.getUser(2));

    console.log("\n=== TEST 2: Retry ===");
    try {
        const result = await api.unreliableService();
        console.log("Result:", result);
    } catch (e: any) {
        console.log("Failed:", e.message);
    }

    console.log("\n=== TEST 3: Throttle ===");
    ThrottleStore.clear();
    for (let i = 1; i <= 5; i++) {
        try {
            const result = await api.rateLimitedApi(`request_${i}`);
            console.log(`Request ${i}:`, result);
        } catch (e: any) {
            console.log(`Request ${i} blocked:`, e.message);
        }
    }

    console.log("\n=== TEST 4: Combined decorators ===");
    CacheStore.clear();
    console.log("Call 1:", await api.fetchData("/api/users"));
    console.log("Call 2:", await api.fetchData("/api/users"));

    console.log("\n=== TEST 5: Error handling ===");
    try {
        await api.getUser(-1);
    } catch (e: any) {
        console.log("Caught error:", e.message);
    }

    MetricsStore.report();
}

runTests().catch(console.error);