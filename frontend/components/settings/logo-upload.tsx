"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ImageIcon, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { api, errorMessage } from "@/lib/api";
import { settingsKey, type Settings } from "./settings-section";

const ACCEPT = ".png,.jpg,.jpeg,.webp";

export function LogoUpload({ logoFileId }: { logoFileId: string | null }) {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [broken, setBroken] = useState<string | null>(null);

  const upload = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      toast.error("The logo must be 5 MB or smaller.");
      return;
    }
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await api.post<{ data: Settings }>("/settings/logo", body);
      queryClient.setQueryData(settingsKey, res.data);
      toast.success("Logo uploaded. It appears once the file passes the security scan.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex size-16 items-center justify-center overflow-hidden rounded-md border bg-secondary">
        {logoFileId && broken !== logoFileId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/v1/branding/logo?v=${encodeURIComponent(logoFileId)}`} alt="Current logo" className="max-h-full max-w-full object-contain" onError={() => setBroken(logoFileId)} />
        ) : (
          <ImageIcon className="size-6 text-muted-foreground" aria-hidden />
        )}
      </div>
      <div className="space-y-1">
        <input ref={input} type="file" accept={ACCEPT} className="sr-only" id="logo-file" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => input.current?.click()}>
          {uploading ? <Spinner /> : <Upload aria-hidden />}
          {logoFileId ? "Replace logo" : "Upload logo"}
        </Button>
        <p className="text-xs text-muted-foreground">
          PNG, JPG or WebP, up to 5 MB.
          {logoFileId && broken === logoFileId ? " The current logo is not available yet (it may still be scanning)." : ""}
        </p>
      </div>
    </div>
  );
}
