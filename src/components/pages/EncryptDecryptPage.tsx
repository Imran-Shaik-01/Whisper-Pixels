import { EncryptFlow } from "../flows/EncryptFlow";
import { DecryptFlow } from "../flows/DecryptFlow";

export interface EncryptDecryptPageProps {
  activeTab: "hide" | "reveal";
}

export function EncryptDecryptPage({ activeTab }: EncryptDecryptPageProps) {
  return (
    <div
      className={`mx-auto w-full max-w-6xl px-4 sm:px-6 space-y-6 ${
        activeTab === "hide" ? "pt-4 pb-10" : "py-10"
      }`}
    >
      <div className="border-b border-[var(--border-subtle)] pb-4">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          {activeTab === "hide" ? "Hide Message" : "Reveal Message"}
        </h1>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          {activeTab === "hide"
            ? "Encrypt and embed a hidden payload into a file locally."
            : "Upload a file or paste encrypted text to find and decrypt a hidden message."}
        </p>
      </div>

      {activeTab === "hide" ? <EncryptFlow /> : <DecryptFlow />}
    </div>
  );
}
