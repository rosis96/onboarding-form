export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-secondary px-4 py-12">
      <div className="mb-8 flex items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-md bg-primary text-sm font-medium text-primary-foreground">R</span>
        <span className="text-sm font-medium">Revcadence Client OS</span>
      </div>
      <main className="w-full max-w-sm">{children}</main>
    </div>
  );
}
