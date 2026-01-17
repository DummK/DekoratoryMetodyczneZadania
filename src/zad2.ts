interface User {
    id: number;
    name: string;
    email: string;
    age: number;
    createdAt: Date;
}

type ValidationRule = {
    type: 'string' | 'number' | 'email';
    minLength?: number;
    min?: number;
    max?: number;
};

function Benchmark(warningThreshold: number = 100) {
    return function (target: any, propertyKey: string, descriptor: PropertyDescriptor) {
        const original = descriptor.value;
        descriptor.value = function (...args: any[]) {
            const start = performance.now();
            const result = original.apply(this, args);
            const duration = performance.now() - start;
            console.log(`Metoda ${propertyKey} wykonana w ${duration.toFixed(2)} ms`);
            if (duration > warningThreshold) {
                console.warn(`⚠️ ${propertyKey} przekroczyła próg ${warningThreshold} ms!`);
            }
            return result;
        };
        return descriptor;
    };
}

function ValidateInput(...rules: (ValidationRule | null)[]) {
    return function (target: any, propertyKey: string, descriptor: PropertyDescriptor) {
        const original = descriptor.value;
        descriptor.value = function (...args: any[]) {
            rules.forEach((rule, i) => {
                if (!rule) return;
                const val = args[i];

                if (val === null || val === undefined) {
                    throw new Error(`Parametr ${i + 1}: nie może być null/undefined`);
                }

                if (rule.type === 'number') {
                    if (typeof val !== 'number') throw new Error(`Parametr ${i + 1}: musi być liczbą`);
                    if (rule.min !== undefined && val < rule.min) throw new Error(`Parametr ${i + 1}: min ${rule.min}`);
                    if (rule.max !== undefined && val > rule.max) throw new Error(`Parametr ${i + 1}: max ${rule.max}`);
                }

                if (rule.type === 'string') {
                    if (typeof val !== 'string') throw new Error(`Parametr ${i + 1}: musi być stringiem`);
                    if (rule.minLength && val.length < rule.minLength) throw new Error(`Parametr ${i + 1}: min ${rule.minLength} znaków`);
                }

                if (rule.type === 'email') {
                    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) throw new Error(`Parametr ${i + 1}: niepoprawny email`);
                }
            });
            return original.apply(this, args);
        };
        return descriptor;
    };
}

class UserManager {
    private users: User[] = [];

    @Benchmark(50)
    @ValidateInput({ type: 'number', min: 1 })
    getUserById(id: number): User | null {
        return this.users.find(u => u.id === id) || null;
    }

    @Benchmark(100)
    @ValidateInput(
        { type: 'string', minLength: 2 },
        { type: 'email' },
        { type: 'number', min: 13, max: 120 }
    )
    createUser(name: string, email: string, age: number): User {
        const user = { id: Date.now(), name, email, age, createdAt: new Date() };
        this.users.push(user);
        return user;
    }

    @Benchmark(50)
    @ValidateInput({ type: 'number', min: 1 })
    deleteUser(id: number): boolean {
        const index = this.users.findIndex(u => u.id === id);
        if (index === -1) return false;
        this.users.splice(index, 1);
        return true;
    }
}

const manager = new UserManager();

console.log("=== POPRAWNE DANE ===");
const user = manager.createUser("Jan Kowalski", "jan@test.pl", 30);
console.log("Utworzono:", user);
console.log("Znaleziono:", manager.getUserById(user.id));
console.log("Usunięto:", manager.deleteUser(user.id));

console.log("\n=== BŁĘDNE DANE ===");
const tests = [
    () => manager.getUserById(-1),
    () => manager.getUserById(null as any),
    () => manager.createUser("A", "jan@test.pl", 30),
    () => manager.createUser("Jan", "zly-email", 30),
    () => manager.createUser("Jan", "jan@test.pl", 10),
    () => manager.createUser("Jan", "jan@test.pl", 150),
    () => manager.deleteUser(0)
];

tests.forEach(test => {
    try { test(); }
    catch (e: any) { console.log("Błąd:", e.message); }
});