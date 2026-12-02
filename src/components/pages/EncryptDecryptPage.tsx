import { EncryptFlow } from "../flows/EncryptFlow";
import { DecryptFlow } from "../flows/DecryptFlow";

export interface EncryptDecryptPageProps {
  activeTab: "hide" | "reveal";
}

export function EncryptDecryptPage({ activeTab }: EncryptDecryptPageProps) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-6">
      <div className="border-b border-[var(--border-subtle)] pb-4">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          {activeTab === "hide" ? "Hide Message" : "Reveal Message"}
        </h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          {activeTab === "hide"
            ? "Encrypt and embed a hidden payload into a carrier file locally."
            : "Scan a carrier file, inspect optional hints, and decrypt locally."}
        </p>
      </div>

      {activeTab === "hide" ? <EncryptFlow /> : <DecryptFlow />}
    </div>
  );
}
