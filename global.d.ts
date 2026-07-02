// global.d.ts 또는 env.d.ts
declare module "*.md" {
  const content: string;
  export default content;
}
