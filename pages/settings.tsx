import { useEffect, useState } from "react";
import Link from "next/link";
import Button from "../components/ui/button";
import Input from "../components/ui/input";
import Select from "../components/ui/select";
import { SettingItem, SettingGroup } from "../components/settings-ui";
import { useAuth } from "../hooks/useAuth";
import { storage, STORAGE_KEYS } from "../lib/storage";
import { db } from "../lib/db";
import { AGENT_CONFIGS } from "../lib/agent-configs";
import { defaultSettings, UserSettings } from "../lib/settings-types";
import { selfModGithubConfig, selfModStatus } from "../lib/selfmod";
import { DriveIntegration } from "../components/integrations/drive";
import { SupabaseIntegration } from "../components/integrations/supabase";
import { DeepResearchSettings } from "../components/settings/deep-research";
import { WebResearchSettings } from "../components/settings/web-research";
import { PINATA_GATEWAY } from "../lib/pinata";
import { CommandPalette } from "../components/command-palette";

// Available models across all providers
const AVAILABLE_MODELS = [
  "gpt-4o",
  "gpt-4o-mini",
  "gpt-4-turbo",
  "gpt-3.5-turbo",
  "claude-3-5-sonnet-20241022",
  "claude-3-opus-20240229",
  "claude-3-haiku-20240307",
  "gemini-1.5-pro",
  "gemini-1.5-flash",
  "llama-3.1-405b",
  "llama-3.1-70b",
  "llama-3.1-8b",
  "mixtral-8x7b",
  "deepseek-chat",
  "deepseek-coder",
];

export default function SettingsPage() {
  const { user, session, signOut } = useAuth();
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [chains, setChains] = useState<Record<string, string[]>>({});
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");

  useEffect(() => {
    async function load() {
      const s = await storage.getItem<UserSettings>(STORAGE_KEYS.SETTINGS, defaultSettings);
      setSettings(s);
      setChains(s?.chains ?? {});
      setLoading(false);
    }
    load();
  }, []);

  const handleSave = async () => {
    if (!settings) return;
    setSaveStatus("saving");
    try {
      await storage.setItem(STORAGE_KEYS.SETTINGS, { ...settings, chains });
      setSaveStatus("saved");
      setTimeout(() => setSaveStatus("idle"), 2000);
    } catch (e) {
      console.error(e);
      setSaveStatus("error");
    }
  };

  const removeModel = (agentId: string, model: string) => {
    setChains((prev) => {
      const next = { ...prev };
      next[agentId] = (next[agentId] ?? []).filter((m) => m !== model);
      return next;
    });
  };

  const addModel = (agentId: string, newModel: string) => {
    setChains((prev) => {
      const next = { ...prev };
      const current = next[agentId] ?? [];
      if (!current.includes(newModel)) {
        next[agentId] = [...current, newModel];
      }
      return next;
    });
  };

  const resetChain = (agentId: string) => {
    const config = AGENT_CONFIGS.find((a) => a.id === agentId);
    setChains((prev) => ({
      ...prev,
      [agentId]: config?.defaultModels ?? [],
    }));
  };

  if (loading) return <div className="p-8 text-slate-400">Loading settings…</div>;
  if (!settings) return <div className="p-8 text-red-500">Failed to load settings</div>;

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-8">
      <h1 className="text-2xl font-bold text-slate-900">Settings</h1>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Profile */}
        <SettingGroup title="Profile" subtitle="Manage your account information">
          <SettingItem label="Name" value={settings.profile?.name ?? ""} />
          <SettingItem label="Email" value={settings.profile?.email ?? ""} />
          <SettingItem
            label="Theme"
            value={settings.profile?.theme ?? "system"}
            render={() => (
              <Select defaultValue={settings.profile?.theme ?? "system"} onValueChange={(v) => setSettings({ ...settings, profile: { ...settings.profile, theme: v as any } })}}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="system">System</SelectItem>
                  <SelectItem value="light">Light</SelectItem>
                  <SelectItem value="dark">Dark</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </SettingGroup>

        {/* Notifications */}
        <SettingGroup title="Notifications" subtitle="Email, push, and desktop alerts">
          <SettingItem
            label="Email notifications"
            value={settings.notifications?.email ?? true ? "On" : "Off"}
            render={() => (
              <Input type="checkbox" checked={settings.notifications?.email ?? true} onChange={(e) => setSettings({ ...settings, notifications: { ...settings.notifications, email: e.target.checked } })}}
            />}
          />
          <SettingItem
            label="Push notifications"
            value={settings.notifications?.push ?? true ? "On" : "Off"}
            render={() => (
              <Input type="checkbox" checked={settings.notifications?.push ?? true} onChange={(e) => setSettings({ ...settings, notifications: { ...settings.notifications, push: e.target.checked } })}}
            />}
          />
        </SettingGroup>

        {/* Integrations */}
        <SettingGroup title="Integrations" subtitle="Google Drive and Supabase">
          <SettingItem label="Google Drive" value="Connected" render={() => <DriveIntegration />} />
          <SettingItem label="Supabase" value="Connected" render={() => <SupabaseIntegration />} />
        </SettingGroup>

        {/* Research */}
        <SettingGroup title="Research" subtitle="Deep research and web search preferences">
          <SettingItem label="Deep Research" value="Configure" render={() => <DeepResearchSettings />} />
          <SettingItem label="Web Research" value="Configure" render={() => <WebResearchSettings />} />
        </SettingGroup>

        {/* Model Chains */}
        <SettingGroup title="Model Chains" subtitle="Manually add or remove models for each agent">
          {AGENT_CONFIGS.map((agent) => {
            const current = chains[agent.id] ?? settings.chains?.[agent.id] ?? agent.defaultModels;
            const [newModel, setNewModel] = useState("");
            return (
              <div key={agent.id} className="border border-slate-200 rounded-lg p-4 mb-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-slate-900">{agent.name}</span>
                  <span className="text-xs text-slate-500">{agent.id}</span>
                </div>
                <div className="flex flex-wrap gap-2 mb-3">
                  {current.map((model) => (
                    <div key={model} className="flex items-center gap-1 px-2 py-1 bg-slate-100 rounded border border-slate-200 text-sm">
                      {model}
                      <button
                        onClick={() => removeModel(agent.id, model)}
                        className="text-red-500 hover:text-red-700"
                        title="Remove"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  {current.length === 0 && <span className="text-xs text-slate-400 italic">No models</span>}
                </div>
                <div className="flex gap-2">
                  <Select
                    value={newModel}
                    onValueChange={setNewModel}
                    className="flex-1"
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Add model…" />
                    </SelectTrigger>
                    <SelectContent>
                      {AVAILABLE_MODELS.map((m) => (
                        <SelectItem key={m} value={m}>{m}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    onClick={() => newModel && addModel(agent.id, newModel)}
                    disabled={!newModel || current.includes(newModel)}
                    size="sm"
                  >
                    Add
                  </Button>
                  <Button
                    onClick={() => resetChain(agent.id)}
                    variant="outline"
                    size="sm"
                  >
                    Reset
                  </Button>
                </div>
              </div>
            );
          })}
        </SettingGroup>

        {/* Self-Modifier */}
        <SettingGroup title="Self-Modifier" subtitle="Agent self-modification status">
          <SettingItem label="Branch" value={selfModGithubConfig().branch} />
          <SettingItem label="Repository" value={selfModGithubConfig().repo} />
          <SettingItem label="Status" value={selfModStatus().status} />
        </SettingGroup>

        {/* Account */}
        <SettingGroup title="Account" subtitle="Sign out and data">
          <SettingItem label="Sign out" value="" render={() => (
            <Button variant="destructive" onClick={() => signOut()}>Sign out</Button>
          )} />
        </SettingGroup>
      </div>

      {saveStatus === "saved" && (
        <div className="flex items-center gap-2 text-green-600 text-sm">
          ✓ Saved
        </div>
      )}
      {saveStatus === "error" && (
        <div className="flex items-center gap-2 text-red-600 text-sm">
          ✕ Save failed
        </div>
      )}
    </div>
  );
}
