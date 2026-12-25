// The help guides in docs/help/ are imported as plain text, set up under
// `webpack` and `turbopack` in next.config.ts (src/lib/help-guides.ts).
declare module '*.md' {
  const text: string;
  export default text;
}
