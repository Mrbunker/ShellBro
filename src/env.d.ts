import type { OpenMode } from "./types.ts";

declare global {
  interface Window {
    find(
      query: string,
      caseSensitive?: boolean,
      backwards?: boolean,
      wrapAround?: boolean,
    ): boolean;
    eval(code: string): unknown;
    __shellBroSiteStyles?: {
      apply(css: string): void;
      clear(): void;
    };
    __shellBroMobileScreen?: {
      apply(homeOrigin: string): void;
    };
    __shellBrowserLinkHandler?: boolean;
    __shellBrowserOpenMode?: OpenMode;
  }
}
