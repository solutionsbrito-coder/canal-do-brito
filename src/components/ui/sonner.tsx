import { useTheme } from "next-themes";
import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

// Acima da BottomNav fixa (~60px) + respiro, mesma fórmula do
// AgoraButton/InstallPrompt: sem isto o toast (incl. o opt-in
// "Seguindo X / Ativar aviso") nascia atrás da navegação inferior.
const TOAST_BOTTOM_OFFSET = "calc(env(safe-area-inset-bottom) + 76px)";

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      position="bottom-center"
      offset={TOAST_BOTTOM_OFFSET}
      mobileOffset={TOAST_BOTTOM_OFFSET}
      style={{ zIndex: 60 }}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster, toast };
