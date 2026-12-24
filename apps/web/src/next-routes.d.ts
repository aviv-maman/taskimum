// Next.js 16.5 emits JSX.Element for typed links and forms. React 19 scopes it to React.JSX.
declare namespace JSX {
  type Element = import("react").JSX.Element;
}
