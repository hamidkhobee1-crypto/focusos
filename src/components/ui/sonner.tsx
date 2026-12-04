"use client"

import { Toaster as Sonner, ToasterProps } from "sonner"
import { useTheme } from "@/components/shared/theme-provider"

/**
 * richColors variables are mapped to the active palette's `--notice-*` tokens
 * (defined per block in globals.css, decision #13). Sonner stylesheets define
 * their own defaults scoped to the toaster element, so the mapping MUST be an
 * inline style — a :root declaration would lose to the element-scoped rule.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useTheme()

  return (
    <Sonner
      theme={resolvedTheme}
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",

          "--success-bg": "var(--notice-success-bg)",
          "--success-border": "var(--notice-success-border)",
          "--success-text": "var(--notice-success-text)",

          "--info-bg": "var(--notice-info-bg)",
          "--info-border": "var(--notice-info-border)",
          "--info-text": "var(--notice-info-text)",

          "--warning-bg": "var(--notice-warning-bg)",
          "--warning-border": "var(--notice-warning-border)",
          "--warning-text": "var(--notice-warning-text)",

          "--error-bg": "var(--notice-error-bg)",
          "--error-border": "var(--notice-error-border)",
          "--error-text": "var(--notice-error-text)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
