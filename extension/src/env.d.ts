declare const __DEV__: boolean;
declare const __API_URL__: string;
declare module '*.txt?raw' {
  const content: string;
  export default content;
}
