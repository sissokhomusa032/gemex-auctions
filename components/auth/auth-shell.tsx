type Props = { title: string; wide?: boolean; children: React.ReactNode };

// Shared simple card for login, registration, verification and password reset.
export function AuthShell({ title, wide, children }: Props) {
  return (
    <section className={`rise mx-auto w-full ${wide ? "max-w-3xl" : "max-w-md"} rounded-xl border border-border bg-background p-6 shadow-sm sm:p-8`}>
      <h1 className="mb-6 text-center font-display text-3xl">{title}</h1>
      {children}
    </section>
  );
}
