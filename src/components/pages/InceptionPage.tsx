import * as React from "react";
import { ArrowRight, Download, KeyRound, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { encryptToEnvelope } from "../../crypto";
import { Button } from "../ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { FileDropzone } from "../ui/file-dropzone";
import { Input } from "../ui/input";

interface InceptionOutputState {
  readonly fileName: string;
  readonly mimeType: string;
  readonly normalBytes: number;
  readonly encryptedBytes: number;
  readonly cipherHex: string;
  readonly outputBytes: Uint8Array;
}

function bytesToHexSample(bytes: Uint8Array, limit = 24): string {
  return Array.from(bytes.subarray(0, Math.min(bytes.length, limit)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join(" ");
}

export function InceptionPage() {
  const [normalInput, setNormalInput] = React.useState("");
  const [carrierNote, setCarrierNote] = React.useState("Standard carrier baseline text.");
  const [password, setPassword] = React.useState("");
  const [hint, setHint] = React.useState("");
  const [attachedFile, setAttachedFile] = React.useState<File | null>(null);
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [errorText, setErrorText] = React.useState<string | null>(null);
  const [output, setOutput] = React.useState<InceptionOutputState | null>(null);

  const handleFileSelect = async (file: File) => {
    setErrorText(null);
    setAttachedFile(file);
    if (
      file.type.startsWith("text/") ||
      file.name.toLowerCase().endsWith(".txt") ||
      file.name.toLowerCase().endsWith(".md")
    ) {
      setCarrierNote(await file.text());
    }
    toast.success(`Selected "${file.name}" as input.`);
  };

  const handleTransform = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);

    if (!normalInput.trim()) {
      setErrorText("Enter normal input text to encrypt.");
      return;
    }
    if (password.length < 8) {
      setErrorText("Password must be at least 8 characters.");
      return;
    }

    setIsProcessing(true);
    try {
      const trimmedHint = hint.trim();
      const envelope = await encryptToEnvelope({
        message: normalInput,
        password,
        medium: "text",
        ...(trimmedHint ? { hint: trimmedHint } : {}),
      });

      const baseBytes = attachedFile
        ? new Uint8Array(await attachedFile.arrayBuffer())
        : new TextEncoder().encode(carrierNote);
      const normalBytes = new TextEncoder().encode(normalInput).length + baseBytes.length;

      const combined = new Uint8Array(baseBytes.length + envelope.length);
      combined.set(baseBytes, 0);
      combined.set(envelope, baseBytes.length);

      setOutput({
        fileName: attachedFile ? `inception-${attachedFile.name}` : "inception-encrypted.bin",
        mimeType: attachedFile?.type || "application/octet-stream",
        normalBytes,
        encryptedBytes: combined.length,
        cipherHex: bytesToHexSample(envelope),
        outputBytes: combined,
      });
      setPassword("");
      toast.success("Encrypted output generated.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to encrypt input.";
      setErrorText(msg);
      toast.error(msg);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setNormalInput("");
    setPassword("");
    setHint("");
    setAttachedFile(null);
    setErrorText(null);
    setOutput(null);
  };

  const handleDownload = () => {
    if (!output) return;
    const copy = new Uint8Array(output.outputBytes.byteLength);
    copy.set(output.outputBytes);
    const blob = new Blob([copy.buffer], { type: output.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = output.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Inception Lab
          </h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Normal input on the left, encrypted output envelope on the right.
          </p>
        </div>

        <Button type="button" variant="ghost" size="sm" onClick={handleReset}>
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </Button>
      </div>

      <form onSubmit={handleTransform} className="grid gap-6 lg:grid-cols-2 items-start">
        <Card className="space-y-4">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Normal Input</CardTitle>
            <CardDescription className="text-xs">
              Plaintext message, baseline carrier input, and key.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="inception-normal-text"
                className="text-xs font-medium text-[var(--text-secondary)]"
              >
                Normal Message
              </label>
              <textarea
                id="inception-normal-text"
                rows={4}
                placeholder="Enter normal message..."
                value={normalInput}
                onChange={(e) => setNormalInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-black/50 p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-white/40 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="inception-baseline"
                className="text-xs font-medium text-[var(--text-secondary)]"
              >
                Carrier Baseline
              </label>
              <textarea
                id="inception-baseline"
                rows={2}
                value={carrierNote}
                onChange={(e) => setCarrierNote(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-black/50 p-3 text-sm text-[var(--text-primary)] focus:border-white/40 focus:outline-none"
              />
            </div>

            <FileDropzone
              label="Drop an optional file for normal input"
              helperText="Processed locally in this browser tab"
              onFileSelect={handleFileSelect}
            />

            {attachedFile && (
              <p className="text-xs text-[var(--text-secondary)]">
                Selected file:{" "}
                <span className="text-[var(--text-primary)]">{attachedFile.name}</span>
              </p>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                id="inception-key"
                type="password"
                autoComplete="new-password"
                label="Password"
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Input
                id="inception-public-hint"
                type="text"
                label="Optional Hint"
                placeholder="Visible before unlock"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
              />
            </div>

            {errorText && (
              <p role="alert" className="text-xs text-rose-400">
                {errorText}
              </p>
            )}

            <Button type="submit" disabled={isProcessing}>
              {isProcessing ? "Generating..." : "Generate Encrypted Output"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </CardContent>
        </Card>

        <Card className="space-y-4">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="h-4 w-4 text-[var(--text-secondary)]" />
              Encrypted Output
            </CardTitle>
            <CardDescription className="text-xs">
              Authenticated cipher envelope generated from normal input.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!output ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-black/30 p-8 text-center text-xs text-[var(--text-secondary)]">
                No encrypted output yet. Provide normal input and a password on the left to
                generate.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-black/50 p-4 text-xs space-y-1.5 text-[var(--text-secondary)]">
                  <p>
                    File: <span className="text-[var(--text-primary)]">{output.fileName}</span>
                  </p>
                  <p>
                    Normal Input:{" "}
                    <span className="text-[var(--text-primary)]">{output.normalBytes} bytes</span>
                  </p>
                  <p>
                    Encrypted Output:{" "}
                    <span className="text-[var(--text-primary)]">
                      {output.encryptedBytes} bytes
                    </span>
                  </p>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    Cipher Envelope Sample (Hex)
                  </span>
                  <pre className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-black/70 p-3 font-mono text-xs text-[var(--text-primary)]">
                    {output.cipherHex}
                  </pre>
                </div>

                <Button type="button" onClick={handleDownload}>
                  <Download className="h-4 w-4" />
                  Download Encrypted Output
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
