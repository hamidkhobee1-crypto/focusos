import { VoiceGuide, type VoiceGuideClip } from "@/components/shared/voice-guide";

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  /** Persian audio guide clip to offer next to the title (e.g. "dashboard"). */
  voiceClip?: VoiceGuideClip;
}

export function PageHeader({ title, description, actions, voiceClip }: PageHeaderProps) {
  return (
    <div className="flex animate-fade-up flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="space-y-1">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>
        {description ? (
          <p className="text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions || voiceClip ? (
        <div className="flex flex-wrap items-center gap-2">
          {voiceClip ? <VoiceGuide clip={voiceClip} /> : null}
          {actions}
        </div>
      ) : null}
    </div>
  );
}
