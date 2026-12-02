import type { ComponentProps } from "react";

export function AdminDateInput({
  className = "",
  type = "date",
  ...props
}: ComponentProps<"input">) {
  const value = String(props.value ?? "");
  return (
    <span className="admin-date-control relative inline-grid min-w-0 max-w-full align-middle">
      <input {...props} type={type} lang="sv-SE" className={className} />
      <span
        aria-hidden="true"
        className="admin-date-value pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm tabular-nums"
      >
        {value
          ? type === "time"
            ? value.slice(0, 5)
            : value
          : type === "time"
            ? "tt:mm"
            : "åååå-mm-dd"}
      </span>
    </span>
  );
}
