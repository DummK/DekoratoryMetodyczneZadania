function LogOperation(
    target: any,
    methodName: string,
    descriptor: PropertyDescriptor
) {
    const originalMethod = descriptor.value as Function;


    descriptor.value = function (...args: any[]) {
        console.log("Nazwa funkcji: " + methodName)
        console.log("Parametry wejściowe: " + args);

        const result =  originalMethod.apply(this, args);

        console.log("Wynik: " + result);

        return result;
    }
}



class Calculator {
    @LogOperation
    add(a: number, b: number): number {
        return a + b;
    }

    @LogOperation
    subtract(a: number, b: number): number {
        return a - b;
    }

    @LogOperation
    divide(a: number, b: number): number {
        return a / b;
    }
}

const c = new Calculator();

c.add(1, 2);
c.subtract(2, 3);
c.divide(1, 3);


