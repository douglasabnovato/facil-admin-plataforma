import * as React from "react";
import * as ProgressPrimitive from "@radix-ui/react-progress";

import { cn } from "@/lib/utils";

/* O valor fica entre 0 e 100: fora disso, o Radix recusa e a barra some para o leitor de tela (R19 da #79).
 * Sem valor, a barra é indeterminada. */
const faixa = (v: number | null | undefined) => (v == null ? v : Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 0);

const Progress = React.forwardRef<
  React.ElementRef<typeof ProgressPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ProgressPrimitive.Root>
>(({ className, value, ...props }, ref) => {
  const v = faixa(value);
  return (
    <ProgressPrimitive.Root
      ref={ref}
      value={v}
      className={cn("relative h-4 w-full overflow-hidden rounded-full bg-secondary", className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        className="h-full w-full flex-1 bg-primary transition-all"
        style={{ transform: `translateX(-${100 - (v ?? 0)}%)` }}
      />
    </ProgressPrimitive.Root>
  );
});
Progress.displayName = ProgressPrimitive.Root.displayName;

export { Progress };
