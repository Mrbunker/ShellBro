import { generatedAvatar } from "./generated-avatar.ts";
import { configurationStorage } from "./config-store.ts";
const KEY = "shell-browser.self-avatar";
export const DEFAULT_SELF_AVATAR = generatedAvatar();
const MAX_DATA_LENGTH = 2_000_000;

export function isAvatarDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_DATA_LENGTH &&
    /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  );
}

export function getSelfAvatar(fallback = DEFAULT_SELF_AVATAR) {
  const saved = configurationStorage.getItem(KEY);
  return isAvatarDataUrl(saved) ? saved : fallback;
}

export function saveSelfAvatar(value: string | null) {
  if (value === null) configurationStorage.removeItem(KEY);
  else {
    if (!isAvatarDataUrl(value)) throw new Error("头像格式不正确");
    configurationStorage.setItem(KEY, value);
  }
  return getSelfAvatar();
}

export function updateSelfAvatarElements(
  root: ParentNode = document,
  source = getSelfAvatar(),
) {
  root
    .querySelectorAll<HTMLImageElement>("[data-self-avatar]")
    .forEach((image) => {
      image.src = source;
    });
}

export async function avatarFromFile(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)
  ) {
    throw new Error("请选择 JPG、PNG、WebP 或 GIF 图片");
  }
  if (file.size > 10 * 1024 * 1024) throw new Error("图片不能超过 10MB");
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("无法创建图片画布");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, 256, 256);
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    context.drawImage(
      image,
      (image.naturalWidth - side) / 2,
      (image.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      256,
      256,
    );
    return canvas.toDataURL("image/jpeg", 0.9);
  } catch {
    throw new Error("这张图片无法读取，请换一张");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
