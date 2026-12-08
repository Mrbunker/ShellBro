import { errorMessage } from "../errors.ts";
import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import {
  getInstalledPlugins,
  installPlugin,
  removePlugin,
  pluginFailures,
} from "../plugins/registry.ts";

export default function PluginManager({
  onChange,
}: {
  onChange: () => Promise<void>;
}) {
  const [repository, setRepository] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const message = await action();
      await onChange();
      setStatus(message);
    } catch (error) {
      setError(errorMessage(error));
      await onChange();
    } finally {
      setBusy(false);
    }
  }
  const installed = getInstalledPlugins();
  return (
    <section className="plugin-management">
      <h2>安装主题插件</h2>
      <p>
        输入 Git 仓库 URL，安装后即可使用。
        {!isTauri() && "仓库安装仅在桌面应用中使用。"}
      </p>
      <form
        className="plugin-install-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!repository.trim() || busy) return;
          void run(async () => {
            const theme = await installPlugin(repository.trim());
            return `已安装 ${theme.name}`;
          });
        }}
      >
        <Input
          id="plugin-repository"
          aria-label="插件仓库 URL"
          value={repository}
          onValueChange={setRepository}
          placeholder="https://github.com/owner/theme-repo"
          disabled={busy || !isTauri()}
        />
        <Button
          id="install-plugin"
          type="submit"
          disabled={busy || !repository.trim() || !isTauri()}
        >
          {busy ? "处理中…" : "安装"}
        </Button>
      </form>
      <div role="status" className="plugin-status">
        {status}
      </div>
      {error && (
        <div role="alert" className="settings-error">
          {error}
        </div>
      )}
      {installed.length > 0 && (
        <div className="installed-plugins">
          {installed.map((record) => (
            <div className="installed-plugin" key={record.manifest.id}>
              <div>
                <strong>{record.manifest.name}</strong>
                <span>
                  v{record.manifest.version} · {record.revision.slice(0, 7)}
                </span>
                <p>{record.repository}</p>
                {pluginFailures.find(
                  (failure) => failure.manifest.id === record.manifest.id,
                ) && (
                  <p className="settings-error">
                    {
                      pluginFailures.find(
                        (failure) => failure.manifest.id === record.manifest.id,
                      )?.error
                    }
                  </p>
                )}
              </div>
              <div className="plugin-actions">
                <Button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await installPlugin(record.repository);
                      return "插件已更新";
                    })
                  }
                >
                  更新
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await removePlugin(record.manifest.id);
                      return "插件已卸载";
                    })
                  }
                >
                  卸载
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
