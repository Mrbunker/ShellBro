import { errorMessage } from "../errors.ts";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { FileInput, FileInputTrigger } from "@ui-sdk/react/file-input";
import { Avatar, AvatarImage, AvatarFallback } from "@ui-sdk/react/avatar";
import { avatarFromFile } from "../self-avatar.ts";

export default function AvatarSettings({
  avatar,
  onAvatar,
}: {
  avatar: string;
  onAvatar: (value: string | null) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function changeAvatar(file: File | null) {
    setBusy(true);
    setError("");
    try {
      await onAvatar(file ? await avatarFromFile(file) : null);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <h2>自己的头像</h2>
      <p>JPG、PNG、WebP 或 GIF，最大 10MB。</p>
      <div className="settings-avatar">
        <Avatar className="settings-avatar-image">
          <AvatarImage id="self-avatar-preview" src={avatar} alt="我的头像" />
          <AvatarFallback>我</AvatarFallback>
        </Avatar>
        <div>
          <div className="avatar-actions">
            <FileInput
              value={[]}
              accept="image/jpeg,image/png,image/webp,image/gif"
              maxFiles={1}
              maxSize={10 * 1024 * 1024}
              disabled={busy}
              onValueChange={(files) => {
                if (files[0]) void changeAvatar(files[0]);
              }}
              onReject={() =>
                setError("请选择 JPG、PNG、WebP 或 GIF 图片，大小不超过 10MB")
              }
            >
              <FileInputTrigger id="choose-avatar">更换头像</FileInputTrigger>
            </FileInput>
            <Button
              id="reset-avatar"
              disabled={busy}
              onClick={() => changeAvatar(null)}
            >
              恢复默认
            </Button>
          </div>
        </div>
      </div>
      <div id="avatar-error" role="alert">
        {error}
      </div>
    </section>
  );
}
