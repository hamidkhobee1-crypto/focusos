"use client";

/**
 * Profile picture card (decision #39) — upload / preview / remove.
 *
 * Professional contract:
 * - The picture is downscaled client-side to 256×256 JPEG before upload
 *   (canvas), so a 10MB phone photo becomes a ~30KB avatar and the server
 *   cap is a backstop, not the first line.
 * - Honest feedback: busy states, real error copy, remove asks confirm via
 *   the app dialog contract, success goes through the announced toast.
 * - The preview never lies: it always reflects the server state after the
 *   mutation (refresh from the settings context).
 */

import * as React from "react";
import { Camera, ImageOff, Loader2, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { UserAvatar } from "@/components/shared/user-avatar";
import { useSettings } from "@/components/shared/settings-context";
import { api } from "@/components/shared/api-client";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const OUTPUT_SIZE = 256;
const MAX_INPUT_BYTES = 10 * 1024 * 1024; // 10MB — before canvas downscale
const ACCEPTED_INPUT_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** Client-side downscale: square-center-crop to 256×256 JPEG (quality 0.85). */
async function downscaleToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;
  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_SIZE;
  canvas.height = OUTPUT_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("CANVAS_UNAVAILABLE");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function AvatarCard() {
  const { user, refresh } = useSettings();
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState<"upload" | "remove" | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  const pickFile = () => fileInputRef.current?.click();

  const onFileChosen = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // allow re-choosing the same file
    if (!file) return;
    if (!ACCEPTED_INPUT_TYPES.includes(file.type)) {
      toast.error("فرمت پشتیبانی نمی‌شود؛ عکس PNG، JPEG یا WebP انتخاب کنید.");
      return;
    }
    if (file.size > MAX_INPUT_BYTES) {
      toast.error("عکس بسیار بزرگ است؛ حداکثر ۱۰ مگابایت.");
      return;
    }
    setBusy("upload");
    try {
      const dataUrl = await downscaleToDataUrl(file);
      await api("/api/auth/avatar", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataUrl }),
      });
      await refresh();
      toast.success("عکس پروفایل به‌روزرسانی شد.");
    } catch (error) {
      const message =
        error instanceof Error && error.message.includes("AVATAR")
          ? "عکس پذیرفته نشد؛ تصویر کوچک‌تری انتخاب کنید."
          : "آپلود انجام نشد؛ دوباره تلاش کنید.";
      toast.error(message);
    } finally {
      setBusy(null);
    }
  };

  const removeAvatar = async () => {
    setBusy("remove");
    try {
      await api("/api/auth/avatar", { method: "DELETE" });
      await refresh();
      toast.success("عکس پروفایل حذف شد.");
    } catch {
      toast.error("حذف انجام نشد؛ دوباره تلاش کنید.");
    } finally {
      setBusy(null);
      setConfirmOpen(false);
    }
  };

  return (
    <Card className="animate-fade-up">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Camera className="size-4 text-primary" aria-hidden="true" />
          عکس پروفایل
        </CardTitle>
        <CardDescription>
          عکس در تمام بخش‌ها — منوی کاربر، نوار کناری و پروفایل — نمایش داده می‌شود. تصویر به‌صورت
          خودکار به مربع ۲۵۶×۲۵۶ برش و کوچک می‌شود.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-6">
        <div className="relative">
          <UserAvatar
            name={user?.name}
            avatar={user?.avatar}
            className={cn("size-24 border-2 border-border shadow-sm", busy && "opacity-60")}
            fallbackClassName="text-3xl font-bold"
          />
          {busy ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
            </div>
          ) : null}
        </div>
        <div className="flex min-w-48 flex-col gap-2">
          <Button type="button" onClick={pickFile} disabled={busy !== null} className="gap-2">
            <Upload className="size-4" aria-hidden="true" />
            {user?.avatar ? "تغییر عکس" : "انتخاب عکس"}
          </Button>
          {user?.avatar ? (
            <Button
              type="button"
              variant="outline"
              className="gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={busy !== null}
              onClick={() => setConfirmOpen(true)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              حذف عکس
            </Button>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <ImageOff className="size-3.5" aria-hidden="true" />
              فعلاً عکسی ثبت نشده؛ حرف اول نام نمایش داده می‌شود.
            </p>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_INPUT_TYPES.join(",")}
            className="hidden"
            aria-hidden="true"
            tabIndex={-1}
            onChange={(e) => void onFileChosen(e)}
          />
        </div>
      </CardContent>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="حذف عکس پروفایل"
        description="عکس حذف می‌شود و به‌جای آن حرف اول نام نمایش داده خواهد شد. این عمل قابل بازگشت نیست."
        confirmLabel="حذف عکس"
        destructive
        onConfirm={() => removeAvatar()}
      />
    </Card>
  );
}
