export function TeslaMark({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M12 2.1c-1.8 1.6-4.5 2.6-7.4 2.8.4 6.3 2.9 10.9 7.4 14.2 4.5-3.3 7-7.9 7.4-14.2C16.5 4.7 13.8 3.7 12 2.1zm0 1.7c1.3.9 2.9 1.5 4.6 1.8-.3 4.6-2.1 8-4.6 10.6-2.5-2.6-4.3-6-4.6-10.6 1.7-.3 3.3-.9 4.6-1.8zM3.2 3.6h17.6v1.2H3.2z"
      />
    </svg>
  );
}

export function TeslaRobotaxiWordmark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2 text-[var(--driver-text,#F3F0E8)]">
      <TeslaMark className={compact ? "h-4 w-4" : "h-5 w-5"} />
      <div className="leading-none">
        <p className={compact ? "text-[11px] font-medium tracking-[0.18em]" : "text-[11px] font-medium tracking-[0.22em]"}>
          TESLA
        </p>
        <p className={compact ? "mt-1 text-[13px] font-medium" : "mt-1 text-[15px] font-medium"}>Robotaxi</p>
      </div>
    </div>
  );
}
