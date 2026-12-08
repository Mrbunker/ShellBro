import type { SiteRuleInput, OpenMode } from "./types.ts";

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
      apply(rules: SiteRuleInput[], homeOrigin: string): void;
      clear(): void;
    };
    __shellBroMobileScreen?: {
      apply(
        rules: SiteRuleInput[],
        globalAgent: string,
        homeOrigin: string,
      ): void;
    };
    __shellBrowserLinkHandler?: boolean;
    __shellBrowserOpenMode?: OpenMode;
  }
}
