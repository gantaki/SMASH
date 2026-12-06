// The runtimes this package runs in (browsers, Node) all have structuredClone; ES2022's lib does not declare it.
declare function structuredClone<T>(value: T): T;
