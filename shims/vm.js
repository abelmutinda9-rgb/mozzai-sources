// Minimal node:vm replacement for the in-app browser runtime.
function createContext(obj = {}) { return obj; }
function runInContext(code, ctx) {
  const fn = new Function("globalThis", "with (globalThis) {\n" + code + "\n}");
  return fn.call(ctx, ctx);
}
function runInNewContext(code, ctx = {}) { return runInContext(code, ctx); }
export default { createContext, runInContext, runInNewContext };
export { createContext, runInContext, runInNewContext };
