import type * as React from "react";
import type { Root } from "react-dom/client";
import type { Theme, Awaitable } from "./types.ts";
import type { createPopoverController } from "@ui-sdk/react/popover";
interface ThemeSelectProps {
  themes: { id: string; name: string }[];
  value: string;
  onChange: (value: string) => void;
  onOpen?: () => void;
  onClose?: () => void;
  id?: string;
  label?: string;
}
interface RadioChoicesProps<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  id?: string;
  disabled?: boolean;
}
interface ControlsOptions {
  themes: Theme[];
  theme: string;
  address: string;
  getAddress: () => string;
  getEditingAddress: () => string;
  onTheme: (id: string) => void;
  onSettings: () => void;
  bookmarkController?: ReturnType<
    typeof createPopoverController<unknown, string>
  >;
  onBookmarks: (event: React.MouseEvent<HTMLElement>) => Awaitable;
  onBrowserMenu: (event: React.MouseEvent<HTMLElement>) => Awaitable;
}
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { PopoverTrigger } from "@ui-sdk/react/popover";
import { Button } from "@ui-sdk/react/button";
import { Input, createInputController } from "@ui-sdk/react/input";
import { Textarea } from "@ui-sdk/react/textarea";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@ui-sdk/react/select";
import { RadioGroup, Radio, RadioIndicator } from "@ui-sdk/react/radio";
import { icon } from "./plugins/shared.ts";
import { attachAddressEditor } from "./address-editor.ts";
import "@ui-sdk/core/web.css";
import "./settings.css";

export function ThemeSelect({
  themes,
  value,
  onChange,
  onOpen,
  onClose,
  id,
  label = "界面外观",
}: ThemeSelectProps) {
  return (
    <Select
      value={value}
      items={themes.map((theme) => ({ value: theme.id, label: theme.name }))}
      onValueChange={(value) => {
        if (value) onChange(value);
      }}
      onOpenChange={(open) => {
        if (open) onOpen?.();
      }}
      onOpenChangeComplete={(open) => {
        if (!open) onClose?.();
      }}
    >
      <SelectTrigger id={id} className="theme-trigger" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="theme-options" sideOffset={6}>
        {themes.map((theme) => (
          <SelectItem key={theme.id} value={theme.id}>
            {theme.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function RadioChoices<T extends string>({
  options,
  value,
  onChange,
  label,
  id,
  disabled = false,
}: RadioChoicesProps<T>) {
  return (
    <RadioGroup
      id={id}
      className="radio-choices"
      aria-label={label}
      value={value}
      disabled={disabled}
      onValueChange={(value) => {
        if (value) onChange(value as T);
      }}
    >
      {options.map((option) => (
        <label className="radio-choice" key={option.value}>
          <Radio value={option.value} aria-label={option.label}>
            <RadioIndicator />
          </Radio>
          <span>{option.label}</span>
        </label>
      ))}
    </RadioGroup>
  );
}

// Keep theme HTML independent of React; mount shared controls in its declared slots.
export function mountControls(
  container: HTMLElement,
  {
    themes,
    theme,
    address,
    getAddress,
    getEditingAddress,
    onTheme,
    onSettings,
    bookmarkController,
    onBookmarks,
    onBrowserMenu,
  }: ControlsOptions,
) {
  const roots: Root[] = [];
  const events = new AbortController();
  container.addEventListener(
    "contextmenu",
    (event) => {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest("aside, .fs-splitter, #contact-splitter") &&
        !target.closest("[data-browser-slot]")
      ) {
        event.preventDefault();
      }
    },
    { signal: events.signal },
  );
  container.querySelectorAll("[data-open-settings]").forEach((button) => {
    button.addEventListener("click", onSettings, { signal: events.signal });
  });
  const inputController = createInputController();
  function setAddress(value: string) {
    flushSync(() => inputController.setValue(value));
    updateSendButtons(value);
  }
  const sendButtons =
    container.querySelectorAll<HTMLButtonElement>("[data-send-button]");
  function updateSendButtons(value: string) {
    sendButtons.forEach((button) => {
      button.disabled = !value.trim();
    });
  }
  function mount(selector: string | HTMLElement, element: React.ReactNode) {
    const slot =
      typeof selector === "string"
        ? container.querySelector(selector)
        : selector;
    if (!slot) return;
    const root = createRoot(slot);
    roots.push(root);
    flushSync(() => root.render(element));
  }
  const multiline =
    container.querySelector<HTMLElement>('[data-ui="address"]')?.dataset
      .multiline === "true";
  mount(
    '[data-ui="address"]',
    multiline ? (
      <Textarea
        id="address"
        aria-label="网址"
        autoComplete="off"
        spellCheck={false}
        rows={1}
        autoResize
        defaultValue={address}
        onValueChange={updateSendButtons}
        controller={inputController}
      />
    ) : (
      <Input
        id="address"
        aria-label="网址"
        type="text"
        autoComplete="off"
        spellCheck={false}
        defaultValue={address}
        onValueChange={updateSendButtons}
        controller={inputController}
      />
    ),
  );
  const field = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    "#address",
  );
  if (field)
    attachAddressEditor(field, {
      readAddress: getAddress,
      readEditingAddress: getEditingAddress,
      writeAddress: setAddress,
      restoreOnBlur: true,
      signal: events.signal,
    });
  mount(
    '[data-ui="theme-picker"]',
    <RadioChoices
      options={themes.map((theme) => ({ value: theme.id, label: theme.name }))}
      label="界面外观"
      value={theme}
      onChange={onTheme}
    />,
  );
  const settingsSlot = container.querySelector<HTMLElement>(
    '[data-ui="settings-button"]',
  );
  mount(
    '[data-ui="settings-button"]',
    <Button
      id="open-settings"
      className={settingsSlot?.dataset.class || ""}
      aria-label="设置"
      title="设置"
      onClick={onSettings}
    >
      <span
        dangerouslySetInnerHTML={{
          __html: icon(settingsSlot?.dataset.icon || "settings"),
        }}
      />
    </Button>,
  );
  for (const [name, label, callback] of [
    ["bookmarks-button", "收藏夹", onBookmarks],
    ["browser-menu", "浏览器菜单", onBrowserMenu],
  ] as const) {
    for (const slot of container.querySelectorAll<HTMLElement>(
      `[data-ui="${name}"]`,
    )) {
      const markup = slot.innerHTML;
      const isPopoverTrigger =
        name === "bookmarks-button" && bookmarkController;
      const Control = isPopoverTrigger ? PopoverTrigger : Button;
      mount(
        slot,
        <Control
          className={slot.dataset.class || ""}
          aria-label={label}
          title={slot.hasAttribute("data-no-tooltip") ? undefined : label}
          aria-haspopup={name === "browser-menu" ? "menu" : "dialog"}
          {...(isPopoverTrigger
            ? { controller: bookmarkController }
            : { onClick: callback })}
        >
          <span dangerouslySetInnerHTML={{ __html: markup }} />
        </Control>,
      );
    }
  }
  updateSendButtons(address);
  return {
    setAddress,
    destroy() {
      events.abort();
      roots.forEach((root) => root.unmount());
    },
  };
}
