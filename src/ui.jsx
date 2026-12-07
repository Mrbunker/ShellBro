import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { PopoverTrigger } from "@ui-sdk/react/popover";
import { Button } from "@ui-sdk/react/button";
import { Input, createInputController } from "@ui-sdk/react/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@ui-sdk/react/select";
import { RadioGroup, Radio, RadioIndicator } from "@ui-sdk/react/radio";
import { icon } from "./plugins/shared.js";
import "@ui-sdk/core/web.css";
import "./settings.css";

export function ThemeSelect({
  themes,
  value,
  onChange,
  onOpen,
  onClose,
  id,
  label = "界面主题",
}) {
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

export function RadioChoices({
  options,
  value,
  onChange,
  label,
  id,
  disabled = false,
}) {
  return (
    <RadioGroup
      id={id}
      className="radio-choices"
      aria-label={label}
      value={value}
      disabled={disabled}
      onValueChange={(value) => {
        if (value) onChange(value);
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
  container,
  {
    themes,
    theme,
    address,
    onTheme,
    onPickerOpen,
    onPickerClose,
    onSettings,
    bookmarkController,
    onBookmarks,
    onBrowserMenu,
  },
) {
  const roots = [];
  const inputController = createInputController();
  function mount(selector, element) {
    const slot = container.querySelector(selector);
    if (!slot) return;
    const root = createRoot(slot);
    roots.push(root);
    flushSync(() => root.render(element));
  }
  mount(
    '[data-ui="address"]',
    <Input
      id="address"
      aria-label="网址"
      type="text"
      autoComplete="off"
      spellCheck={false}
      defaultValue={address}
      controller={inputController}
    />,
  );
  mount(
    '[data-ui="theme-picker"]',
    <RadioChoices
      options={themes.map((theme) => ({ value: theme.id, label: theme.name }))}
      label="界面主题"
      value={theme}
      onChange={onTheme}
    />,
  );
  const settingsSlot = container.querySelector('[data-ui="settings-button"]');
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
  ]) {
    const slot = container.querySelector(`[data-ui="${name}"]`);
    if (!slot) continue;
    const markup = slot.innerHTML;
    const isPopoverTrigger = name === "bookmarks-button" && bookmarkController;
    const Control = isPopoverTrigger ? PopoverTrigger : Button;
    mount(
      `[data-ui="${name}"]`,
      <Control
        className={slot.dataset.class || ""}
        aria-label={label}
        title={label}
        aria-haspopup={name === "browser-menu" ? "menu" : "dialog"}
        {...(isPopoverTrigger
          ? { controller: bookmarkController }
          : { onClick: callback })}
      >
        <span dangerouslySetInnerHTML={{ __html: markup }} />
      </Control>,
    );
  }
  return {
    setAddress(value) {
      flushSync(() => inputController.setValue(value));
    },
    destroy() {
      roots.forEach((root) => root.unmount());
    },
  };
}
