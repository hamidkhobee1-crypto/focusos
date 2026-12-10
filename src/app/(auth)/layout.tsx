import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ورود به FocusOS",
};

export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <img src="/icon.svg" alt="FocusOS" className="size-14" />
          <div className="space-y-1">
            <p className="text-2xl font-bold tracking-tight">FocusOS</p>
            <p className="text-sm text-muted-foreground">از ایده تا نتیجه واقعی</p>
          </div>
          {/* Creator attribution (decision #47) — locked by
              tests/unit/attribution.test.ts. */}
          <p className="text-xs text-muted-foreground">
            ساختهٔ <span className="font-medium text-foreground/70" dir="ltr">Dr.Hamid</span>
          </p>
        </div>
        {children}
      </div>
    </div>
  );
}
