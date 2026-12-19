// content.css is imported as a string (webpack `asset/source`) and applied via adoptedStyleSheets.
declare module '*.css' {
  const css: string;
  export default css;
}
