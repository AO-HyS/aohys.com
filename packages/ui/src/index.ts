// @aohys/ui — shadcn/ui (base-nova) on Base UI (@base-ui/react) with Phosphor
// icons, themed by @aohys/design-tokens. Prefer subpath imports in hot paths:
//   @aohys/ui/components/button, @aohys/ui/management/status-badge,
//   @aohys/ui/icons, @aohys/ui/utils

// Core primitives
export * from "./components/alert";
export * from "./components/badge";
export * from "./components/button";
export * from "./components/card";
export * from "./components/input";
export * from "./components/label";
export * from "./components/separator";
export * from "./components/skeleton";
export * from "./components/spinner";
export * from "./components/textarea";

// Overlays and popups
export * from "./components/alert-dialog";
export * from "./components/select";
export * from "./components/sheet";
export * from "./components/tabs";
export * from "./components/tooltip";

// Data, forms, feedback and layout
export * from "./components/empty";
export * from "./components/field";
export * from "./components/sidebar";
export * from "./components/sonner";
export * from "./components/table";
export * from "./components/toast";

// AOHYS Dashboard Kit (management primitives)
export * from "./management";

// Hooks, utils and icons
export { useIsMobile } from "./hooks/use-mobile";
export { cn } from "./lib/utils";
export * from "./icons";
