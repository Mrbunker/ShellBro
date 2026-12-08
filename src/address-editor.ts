type AddressField = HTMLInputElement | HTMLTextAreaElement;

interface AddressEditorOptions {
  readAddress: () => string;
  readEditingAddress: () => string;
  writeAddress: (value: string) => void;
  restoreOnBlur: boolean;
  signal: AbortSignal;
}

export function attachAddressEditor(
  field: AddressField,
  {
    readAddress,
    readEditingAddress,
    writeAddress,
    restoreOnBlur,
    signal,
  }: AddressEditorOptions,
) {
  const document = field.ownerDocument;
  const window = document.defaultView!;
  const options = { signal };
  const element: HTMLElement = field;
  let press:
    { x: number; y: number; selectAll: boolean; dragged: boolean } | undefined;
  let submitPress = false;
  let releaseTimer: ReturnType<typeof setTimeout> | undefined;
  let windowBlurred = false;
  const restore = () => writeAddress(readAddress());
  const reveal = () => {
    if (!field.value) writeAddress(readEditingAddress());
  };

  element.addEventListener(
    "mousedown",
    (event) => {
      press =
        event.button === 0
          ? {
              x: event.clientX,
              y: event.clientY,
              selectAll:
                event.detail === 1 &&
                (document.activeElement !== field || windowBlurred),
              dragged: false,
            }
          : undefined;
      windowBlurred = false;
      if (event.button === 0) reveal();
    },
    options,
  );
  element.addEventListener(
    "focus",
    () => {
      reveal();
      if (!press) field.select();
    },
    options,
  );
  document.addEventListener(
    "mousemove",
    (event) => {
      if (
        press &&
        (Math.abs(event.clientX - press.x) > 4 ||
          Math.abs(event.clientY - press.y) > 4)
      )
        press.dragged = true;
    },
    options,
  );
  element.addEventListener(
    "mouseup",
    (event) => {
      if (event.button === 0 && press?.selectAll && !press.dragged) {
        field.setSelectionRange(0, field.value.length, "backward");
      }
    },
    options,
  );
  document.addEventListener(
    "pointerdown",
    (event) => {
      submitPress = event
        .composedPath()
        .some(
          (node) =>
            node instanceof HTMLButtonElement &&
            node.type === "submit" &&
            node.form === field.form,
        );
    },
    { ...options, capture: true },
  );
  document.addEventListener(
    "mouseup",
    () => {
      press = undefined;
      clearTimeout(releaseTimer);
      // A submit button blurs the field before its click submits the form.
      releaseTimer = setTimeout(() => {
        if (submitPress && restoreOnBlur && document.activeElement !== field)
          restore();
        submitPress = false;
      }, 0);
    },
    options,
  );
  field.form?.addEventListener(
    "submit",
    () => {
      submitPress = false;
    },
    options,
  );
  element.addEventListener(
    "blur",
    () => {
      press = undefined;
      if (restoreOnBlur && !submitPress) restore();
    },
    options,
  );
  window.addEventListener(
    "blur",
    () => {
      windowBlurred = true;
      press = undefined;
      if (restoreOnBlur && !submitPress) restore();
    },
    options,
  );
  element.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      writeAddress(readEditingAddress());
      field.select();
    },
    options,
  );
  signal.addEventListener("abort", () => clearTimeout(releaseTimer), {
    once: true,
  });
}
